"""用项目里的 SEQ 模拟器生成可离线播放的 asumr.yo 演示。"""
import argparse
import io
import json
import sys
import webbrowser
from contextlib import redirect_stdout
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(ROOT))
import cpu

OUTPUT = ROOT / "asumr.html"
STAGES = ("fetch", "decode", "execute", "memory_stage", "write_back", "update_pc")


class Recorder(cpu.Y86Simulator):
    """在原有 run() 调用各阶段时记录信号，全程只执行一遍程序。"""

    def __init__(self):
        super().__init__()
        self.instructions = []
        self.access = None
        self.record_memory = False
        for stage in STAGES:
            setattr(self, stage, self.observe(stage, getattr(self, stage)))

    def read_mem(self, addr, size):
        value = super().read_mem(addr, size)
        if self.record_memory:
            self.access = ["read", addr, self.to_signed64(value)]
        return value

    def write_mem(self, addr, size, val):
        super().write_mem(addr, size, val)
        if self.record_memory:
            self.access = ["write", addr, self.to_signed64(val)]

    def snapshot(self):
        # 本程序所有数据和地址都在 JavaScript 的安全整数范围内。
        return {
            "pc": self.PC,
            "regs": {name: self.to_signed64(self.REG[i])
                     for i, name in self.REG_NAMES.items()},
            "cc": dict(self.CC),
            "stat": self.STAT,
        }

    def observe(self, name, original):
        def stage():
            if name == "fetch":
                self.access = None
                self.instructions.append({"before": self.snapshot(), "stages": []})
            item = self.instructions[-1]
            self.record_memory = name == "memory_stage"
            original()
            self.record_memory = False
            item["stages"].append(self.snapshot())
            if name == "fetch":
                if self.STAT == cpu.HLT:
                    item.update(icode=self.icode, ifun=self.ifun, bytes="00")
                else:
                    item.update(icode=self.icode, ifun=self.ifun,
                                rA=self.REG_NAMES.get(self.rA), rB=self.REG_NAMES.get(self.rB),
                                valC=self.to_signed64(self.valC), valP=self.valP,
                                bytes=self.memory[self.PC:self.valP].hex())
            elif name == "decode":
                item.update(valA=self.to_signed64(self.valA), valB=self.to_signed64(self.valB))
            elif name == "execute":
                item.update(valE=self.to_signed64(self.valE), Cnd=self.Cnd)
            elif name == "memory_stage":
                item.update(valM=self.to_signed64(self.valM), access=self.access)
        return stage


def record():
    source = (ROOT / "test/asumr.yo").read_text(encoding="utf-8")
    sim = Recorder()
    sim.load_program(io.StringIO(source))
    with redirect_stdout(io.StringIO()):
        sim.run()
    expected = json.loads((ROOT / "answer/asumr.json").read_bytes())
    if sim.trace != expected:
        raise ValueError("CPU 执行轨迹与 answer/asumr.json 不符，已停止生成。")

    # 只取实际执行过的代码行，保留原汇编中的标签和操作数。
    code = {}
    executed = {item["before"]["pc"] for item in sim.instructions}
    for line in source.splitlines():
        left, _, asm = line.partition("|")
        addr, _, raw = left.partition(":")
        if raw.strip() and int(addr, 16) in executed:
            code[int(addr, 16)] = " ".join(asm.split("#")[0].split(":")[-1].split())

    return {"code": code, "program": sim.instructions}


def build():
    data = record()
    html = (HERE / "index.html").read_text(encoding="utf-8")
    for file in ("style.css", "board.js", "player.js"):
        html = html.replace("/* " + file + " */", (HERE / file).read_text(encoding="utf-8"))
    html = html.replace("/* data */", json.dumps(data, separators=(",", ":")).replace("</", "<\\/"))
    OUTPUT.write_text(html, encoding="utf-8")
    steps = data["program"]
    print(f"asumr.yo | {len(steps)} instructions | "
          f"{sum(len(i['stages']) for i in steps)} stages | verified against answer/asumr.json")
    print(OUTPUT)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--open", action="store_true", help="生成后在浏览器中打开")
    args = parser.parse_args()
    build()
    if args.open:
        webbrowser.open(OUTPUT.as_uri() + "#start")
