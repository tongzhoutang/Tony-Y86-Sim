import sys
import json
import struct

# --- 常量定义 ---
AOK, HLT, ADR, INS = 1, 2, 3, 4

RAX, RCX, RDX, RBX, RSP, RBP, RSI, RDI = 0, 1, 2, 3, 4, 5, 6, 7
R8, R9, R10, R11, R12, R13, R14, RNONE = 8, 9, 10, 11, 12, 13, 14, 15

I_HALT, I_NOP, I_RRMOVQ, I_IRMOVQ = 0, 1, 2, 3
I_RMMOVQ, I_MRMOVQ, I_ALU, I_JMP = 4, 5, 6, 7
I_CALL, I_RET, I_PUSHQ, I_POPQ = 8, 9, 10, 11

ALU_ADD, ALU_SUB, ALU_AND, ALU_XOR = 0, 1, 2, 3

# 只有 OPq、条件传送和跳转使用非零功能码。
MAX_IFUN = {I_ALU: ALU_XOR, I_RRMOVQ: 6, I_JMP: 6}


class Y86Simulator:
    def __init__(self, mem_size=8192):
        self.REG_NAMES = {
            0: "rax", 1: "rcx", 2: "rdx", 3: "rbx", 4: "rsp", 5: "rbp", 6: "rsi", 7: "rdi",
            8: "r8", 9: "r9", 10: "r10", 11: "r11", 12: "r12", 13: "r13", 14: "r14"
        }
        self.mem_size = mem_size
        self.memory = bytearray(mem_size)
        self.PC = 0
        self.STAT = AOK
        
        self.REG = {i: 0 for i in range(15)}
        self.REG[RNONE] = 0 
        
        self.CC = {"ZF": 1, "SF": 0, "OF": 0}
        
        # CPU 内部暂存器 / 数据通路状态变量 (用于在多周期状态机的各阶段间传递当前指令的数据)
        self.icode = I_NOP
        self.ifun = 0
        self.rA = RNONE
        self.rB = RNONE
        self.valC = 0
        self.valP = 0
        self.valA = 0
        self.valB = 0
        self.valE = 0
        self.valM = 0
        self.Cnd = False

        self.trace = []

    # ---------------- 辅助方法 ----------------
    def to_signed64(self, val):
        """将无符号 64 位整数截断并转换为有符号补码整数"""
        val = val & 0xFFFFFFFFFFFFFFFF
        if val & 0x8000000000000000:
            val -= 0x10000000000000000
        return val
    
    def sign_extend(self, val, bits=64):
        """将指定位数的无符号整数转换为补码有符号整数"""
        sign_bit = 1 << (bits - 1)
        return (val & (sign_bit - 1)) - (val & sign_bit)
    
    def uint64(self, val):
        """将数值截断为 64 位无符号整数"""
        return val & 0xFFFFFFFFFFFFFFFF
        
    def read_mem(self, addr, size):
        """从指定内存地址读取指定字节数的数据，若地址越界则触发 ADR 异常"""
        if addr < 0 or addr + size > self.mem_size:
            self.STAT = ADR
            return 0
        data = self.memory[addr : addr+size]
        if size == 1:
            return data[0]
        elif size == 8:
            return struct.unpack('<Q', data)[0]
        return 0

    def write_mem(self, addr, size, val):
        """将数据写入指定的内存地址，若地址越界则触发 ADR 异常"""
        if addr < 0 or addr + size > self.mem_size:
            self.STAT = ADR
            return
        if size == 8:
            self.memory[addr : addr+size] = struct.pack('<Q', self.uint64(val))
            
    def check_cond(self, ifun):
        """根据当前条件码寄存器，判断跳转或条件传送是否满足"""
        zf, sf, of = self.CC["ZF"], self.CC["SF"], self.CC["OF"]
        if ifun == 0: return True                  
        if ifun == 1: return (sf ^ of) | zf        
        if ifun == 2: return sf ^ of               
        if ifun == 3: return zf                    
        if ifun == 4: return not zf                
        if ifun == 5: return not (sf ^ of)         
        if ifun == 6: return not (sf ^ of) and not zf 
        return False

    # ---------------- 顺序执行的六个阶段 ----------------

    def fetch(self):
        """取指：解析变长指令，计算顺序执行时的下一地址 valP。"""
        byte0 = self.read_mem(self.PC, 1)
        if self.STAT != AOK:
            return

        self.icode = byte0 >> 4
        self.ifun = byte0 & 0x0F

        if self.icode > I_POPQ or self.ifun > MAX_IFUN.get(self.icode, 0):
            self.STAT = INS
            return
        if self.icode == I_HALT:
            self.STAT = HLT
            return

        need_reg = self.icode in (
            I_RRMOVQ, I_IRMOVQ, I_RMMOVQ, I_MRMOVQ, I_ALU, I_PUSHQ, I_POPQ
        )
        need_valC = self.icode in (I_IRMOVQ, I_RMMOVQ, I_MRMOVQ, I_JMP, I_CALL)

        # 未编码的字段恢复默认值，避免沿用上一条指令的操作数。
        self.rA = self.rB = RNONE
        self.valC = 0
        addr = self.PC + 1
        if need_reg:
            reg_byte = self.read_mem(addr, 1)
            if self.STAT != AOK:
                return
            self.rA = reg_byte >> 4
            self.rB = reg_byte & 0x0F
            addr += 1

        if need_valC:
            self.valC = self.read_mem(addr, 8)
            if self.STAT != AOK:
                return
            addr += 8

        self.valP = addr

    def decode(self):
        """译码：选择两个源寄存器，读取本条指令执行前的值。"""
        srcA = RNONE    # 用于读取
        srcB = RNONE    # 用于计算

        if self.icode in (I_RRMOVQ, I_RMMOVQ, I_ALU, I_PUSHQ):
            srcA = self.rA
        elif self.icode in (I_POPQ, I_RET):
            srcA = RSP  # 保留旧栈顶作为访存地址

        if self.icode in (I_RMMOVQ, I_MRMOVQ, I_ALU):
            srcB = self.rB
        elif self.icode in (I_PUSHQ, I_POPQ, I_CALL, I_RET):
            srcB = RSP  # 用于计算新栈顶

        self.valA = self.REG[srcA]
        self.valB = self.REG[srcB]

    def execute(self):
        """执行：计算传送值、有效地址或运算结果，并判断传送和跳转条件。"""
        self.valE = 0
        self.Cnd = False

        if self.icode in (I_RRMOVQ, I_JMP):
            self.Cnd = bool(self.check_cond(self.ifun))

        if self.icode == I_RRMOVQ:
            self.valE = self.valA
        elif self.icode == I_IRMOVQ:
            self.valE = self.valC
        elif self.icode in (I_RMMOVQ, I_MRMOVQ):
            self.valE = self.uint64(self.valB + self.valC)
        elif self.icode in (I_PUSHQ, I_CALL):
            self.valE = self.uint64(self.valB - 8)
        elif self.icode in (I_POPQ, I_RET):
            self.valE = self.uint64(self.valB + 8)
        elif self.icode == I_ALU:
            self._execute_opq()

    def _execute_opq(self):
        """仅 OPq 更新条件码，地址计算和栈指针调整保留原条件码。"""
        aluA = self.sign_extend(self.valA)
        aluB = self.sign_extend(self.valB)

        if self.ifun == ALU_ADD:
            result = aluB + aluA
        elif self.ifun == ALU_SUB:
            result = aluB - aluA  # subq rA, rB 的目标是 rB
        elif self.ifun == ALU_AND:
            result = aluB & aluA
        else:  # ALU_XOR，取指时已校验功能码
            result = aluB ^ aluA

        # Python 保留精确结果。用截断前的值判断溢出，用低 64 位判断零和符号。
        self.valE = self.uint64(result)
        self.CC["ZF"] = int(self.valE == 0)
        self.CC["SF"] = self.valE >> 63
        self.CC["OF"] = int(not (-(1 << 63) <= result < (1 << 63)))

    def memory_stage(self):
        """访存：读写内存。压栈写入新栈顶，弹栈从旧栈顶读取。"""
        self.valM = 0

        if self.icode in (I_RMMOVQ, I_PUSHQ):
            # pushq %rsp 压入的是译码时保存的旧 %rsp。
            self.write_mem(self.valE, 8, self.valA)  # valA写进valE地址的内存里
        elif self.icode == I_CALL:
            self.write_mem(self.valE, 8, self.valP)  # 保存返回地址
        elif self.icode == I_MRMOVQ:
            self.valM = self.read_mem(self.valE, 8)
        elif self.icode in (I_POPQ, I_RET):
            self.valM = self.read_mem(self.valA, 8)

    def write_back(self):
        """写回：分别选择 ALU 结果和内存读出值的目标寄存器。"""
        dstE = RNONE
        dstM = RNONE

        if self.icode in (I_IRMOVQ, I_ALU):
            dstE = self.rB
        elif self.icode == I_RRMOVQ and self.Cnd:
            dstE = self.rB
        elif self.icode in (I_PUSHQ, I_POPQ, I_CALL, I_RET):
            dstE = RSP

        if self.icode in (I_MRMOVQ, I_POPQ):
            dstM = self.rA

        # popq %rsp 的两个目标相同，后写入的 valM 必须覆盖递增后的栈指针。
        if dstE != RNONE:
            self.REG[dstE] = self.valE
        if dstM != RNONE:
            self.REG[dstM] = self.valM

    def update_pc(self):
        """更新 PC：选择调用或跳转目标、栈中的返回地址或顺序地址。"""
        if self.icode == I_CALL or (self.icode == I_JMP and self.Cnd):
            self.PC = self.valC
        elif self.icode == I_RET:
            self.PC = self.valM
        else:
            self.PC = self.valP

    # ---------------- JSON 序列化输出 ----------------
    def dump_state(self):
        """将当前状态转存为字典"""
        mem_dump = {}
        for addr in range(0, self.mem_size, 8):
            val = struct.unpack('<q', self.memory[addr:addr+8])[0]
            if val != 0:
                mem_dump[str(addr)] = val

        state = {
            "CC": dict(self.CC),
            "MEM": mem_dump,
            "PC": self.PC,
            "REG": {self.REG_NAMES[k]: self.to_signed64(v) for k, v in sorted(self.REG.items()) if k != RNONE},
            "STAT": self.STAT
        }
        self.trace.append(state)

    # ---------------- 入口流转 ----------------
    def load_program(self, file_obj):
        """解析器 Parser"""
        for line in file_obj:
            idx = line.find('|')
            code_part = line[:idx].strip() if idx != -1 else line.strip()
            if not code_part: continue
            if ':' in code_part:
                addr_str, data_str = code_part.split(':', 1)
                addr_str, data_str = addr_str.strip(), data_str.strip()
                if addr_str and data_str:
                    addr = int(addr_str, 16)
                    data_bytes = bytes.fromhex(data_str)
                    for i, b in enumerate(data_bytes):
                        if addr + i < len(self.memory):
                            self.memory[addr + i] = b

    def run(self):
        """主循环：时钟步进"""
        while self.STAT == AOK:
            self.fetch()
            if self.STAT != AOK: 
                self.dump_state()
                break
                
            self.decode()
            self.execute()
            self.memory_stage()

            # 访存越界仍要完成写回，随后停在当前 PC，便于定位出错指令。
            self.write_back()
            
            if self.STAT != AOK: 
                self.dump_state()
                break
                
            self.update_pc()
            self.dump_state()
            
        print(json.dumps(self.trace, indent=4))

if __name__ == "__main__":
    sim = Y86Simulator()
    sim.load_program(sys.stdin)
    sim.run()
