// Diagnostic: scan all address/baud/register combinations to find the sensor
import { SerialPort } from "serialport";

function crc16Modbus(data: Uint8Array): number {
  let crc = 0xffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) {
      crc = crc & 1 ? (crc >> 1) ^ 0xa001 : crc >> 1;
    }
  }
  return crc & 0xffff;
}

function crcBytes(data: Uint8Array): Buffer {
  const crc = crc16Modbus(data);
  return Buffer.from([crc & 0xff, (crc >> 8) & 0xff]);
}

function buildFrame(addr: number, func: number, start: number, count: number): Buffer {
  const p = Buffer.alloc(6);
  p[0] = addr; p[1] = func;
  p.writeUInt16BE(start, 2); p.writeUInt16BE(count, 4);
  return Buffer.concat([p, crcBytes(p)]);
}

function hex(b: Buffer): string {
  return b.toString("hex").match(/../g)?.join(" ").toUpperCase() ?? "";
}

async function exchange(port: string, baud: number, frame: Buffer, timeoutMs = 1000): Promise<Buffer> {
  return new Promise((resolve) => {
    const sp = new SerialPort({ path: port, baudRate: baud, dataBits: 8, parity: "none", stopBits: 1, autoOpen: false });
    const chunks: Buffer[] = [];
    let done = false;
    const finish = (data: Buffer) => {
      if (done) return;
      done = true;
      sp.isOpen ? sp.close(() => resolve(data)) : resolve(data);
    };
    const timer = setTimeout(() => finish(Buffer.concat(chunks)), timeoutMs);
    sp.on("data", (c: Buffer) => { chunks.push(c); if (Buffer.concat(chunks).length >= 11) { clearTimeout(timer); finish(Buffer.concat(chunks)); } });
    sp.on("error", () => finish(Buffer.alloc(0)));
    sp.open((e) => { if (e) { finish(Buffer.alloc(0)); return; } sp.write(frame); });
  });
}

async function main() {
  const port = process.argv[2] || "COM9";
  const bauds = [9600, 4800, 19200, 38400];
  const addrs = [0x01, 0x11, 0x02, 0x03, 0x10, 0x20, 0xFF];
  const funcs = [0x03, 0x04];
  const starts = [0x0000, 0x04D9];

  console.log(`Scanning sensor on ${port}...`);
  console.log("If nothing found, try swapping RS485 A/B wires then run again.\n");

  for (const baud of bauds) {
    for (const addr of addrs) {
      for (const func of funcs) {
        for (const start of starts) {
          const frame = buildFrame(addr, func, start, 3);
          const resp = await exchange(port, baud, frame, 800);
          if (resp.length >= 5) {
            const crc = crc16Modbus(resp.subarray(0, -2));
            const crcOk = resp[resp.length-2] === (crc & 0xff) && resp[resp.length-1] === ((crc >> 8) & 0xff);
            console.log(`FOUND! baud=${baud} addr=0x${addr.toString(16).padStart(2,"0")} func=0x${func.toString(16)} start=0x${start.toString(16).padStart(4,"0")} crc=${crcOk?"OK":"BAD"}`);
            console.log(`  TX: ${hex(frame)}`);
            console.log(`  RX: ${hex(resp)}`);
            if (crcOk && resp.length >= 11) {
              if (start === 0x0000) {
                const temp = (resp.readInt16BE(5)) / 10;
                const hum = resp.readUInt16BE(7) / 10;
                console.log(`  => temp=${temp}°C  hum=${hum}%RH`);
              } else {
                const temp = (resp.readUInt16BE(3) - 400) / 10;
                const hum = resp.readUInt16BE(5) / 10;
                console.log(`  => temp=${temp}°C  hum=${hum}%RH (power-industry scale)`);
              }
            }
          }
        }
      }
    }
    process.stdout.write(`baud ${baud} done\n`);
  }
  console.log("\nScan complete.");
}

main().catch(console.error);
