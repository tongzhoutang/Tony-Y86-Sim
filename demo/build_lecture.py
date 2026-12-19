"""生成指令讲解页。运行 python -B demo/build_lecture.py，无外部依赖。"""
import io
import json
from contextlib import redirect_stdout

from build import HERE, ROOT, Recorder, STAGES, cpu, record


class WriteLog(dict):
    """保留两次写入同一寄存器的顺序，尤其是 popq %rsp。"""

    def __init__(self, regs):
        super().__init__(regs)
        self.events = []

    def __setitem__(self, reg, val):
        self.events.append([reg, val])
        super().__setitem__(reg, val)


def example(asm, raw, zf=0):
    """在同一组初始状态上分别执行一条指令，避免示例之间相互影响。"""
    sim = Recorder()
    sim.PC = 0x40
    sim.CC["ZF"] = zf
    sim.REG.update({cpu.RAX: 3, cpu.RDX: 10, cpu.RBX: 0x80, cpu.RSP: 0x100})
    sim.write_mem(0x88, 8, 42)
    sim.write_mem(0x100, 8, 0x49)
    sim.load_program(io.StringIO("0x040: " + raw))
    for name in STAGES:
        getattr(sim, name)()
        if sim.STAT != cpu.AOK:
            break
    t = sim.instructions[0]
    assert sim.STAT in (cpu.AOK, cpu.HLT) and t["bytes"] == raw
    t.update(asm=asm, memBefore={0x88: 42, 0x100: 0x49})
    return t


def stack_question(program, index):
    sim = Recorder()
    sim.REG = WriteLog(sim.REG)
    sim.load_program(io.StringIO((ROOT / f"test/{program}.yo").read_text(encoding="utf-8")))
    with redirect_stdout(io.StringIO()):
        sim.run()
    assert sim.trace == json.loads((ROOT / f"answer/{program}.json").read_bytes())
    t = sim.instructions[index]
    t["rspWrites"] = [v for reg, v in sim.REG.events if reg == cpu.RSP]
    return t


def collect():
    examples = [
        [example("halt", "00")], [example("nop", "10")],
        [example("rrmovq %rdx, %rax", "2020"), example("cmove %rdx, %rax", "2320", 1),
         example("cmove %rdx, %rax", "2320")],
        [example("irmovq $10, %rax", "30f00a00000000000000")],
        [example("rmmovq %rdx, 8(%rbx)", "40230800000000000000")],
        [example("mrmovq 8(%rbx), %rax", "50030800000000000000")],
        [example(f"{op} %rdx, %rax", f"6{i}20") for i, op in enumerate(["addq", "subq", "andq", "xorq"])],
        [example("je 0x080", "738000000000000000", 1), example("je 0x080", "738000000000000000"),
         example("jmp 0x080", "708000000000000000")],
        [example("call 0x080", "808000000000000000")], [example("ret", "90")],
        [example("pushq %rdx", "a02f")], [example("popq %rax", "b00f")]
    ]
    for op, variants in enumerate(examples):
        assert all(t["icode"] == op for t in variants)
    push = stack_question("pushquestion", 1)
    pop = stack_question("poptest", 3)
    assert push["access"] == ["write", 0xf8, 0x100]
    assert pop["rspWrites"][-2:] == [0x100, 0xabcd]
    return dict(examples=examples, questions=[push, pop], **record())


if __name__ == "__main__":
    data = collect()
    page = (HERE / "lecture.template.html").read_text(encoding="utf-8")
    for name in ("lecture.css", "lecture.js", "figures.js"):
        page = page.replace("/* " + name + " */", (HERE / name).read_text(encoding="utf-8"))
    page = page.replace("/* trace */", json.dumps(data, separators=(",", ":")).replace("</", "<\\/"))
    (ROOT / "lecture.html").write_text(page, encoding="utf-8")
    print("lecture.html | 12 opcodes |", sum(map(len, data["examples"])),
          "examples | 2 stack questions |", len(data["program"]), "asumr.yo instructions")
