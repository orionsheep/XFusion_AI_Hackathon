import { spawnSync } from "node:child_process";
import { closeSync, openSync, readSync, readdirSync, writeSync } from "node:fs";

type SerialPortModule = typeof import("serialport");
type SerialPortConstructor = SerialPortModule["SerialPort"];

let serialPortModulePromise: Promise<SerialPortModule | undefined> | undefined;

async function loadSerialPortModule(): Promise<SerialPortModule | undefined> {
  serialPortModulePromise ??= import("serialport").catch(() => undefined);
  return serialPortModulePromise;
}

export const SENSOR_DEFAULT_ADDRESSES = [0x11, 0x01];
export const SENSOR_READ_FUNCTIONS = [0x03, 0x04];
export const LIGHT_DEFAULT_ADDRESS = 0xff;
export const LIGHT_REGISTER = 0x00c2;
export const LIGHT_OFF = 0x0060;
export const SOUND_PLAY_BY_INDEX_COMMAND = 0x03;
export const SOUND_SET_VOLUME_COMMAND = 0x06;
export const SOUND_SET_DEVICE_COMMAND = 0x09;
export const SOUND_PLAY_COMMAND = 0x0f;
export const SOUND_STOP_COMMAND = 0x16;
export const SOUND_ONLY_LIGHT_STATE = 0x60;
export const SOUND_DEFAULT_FOLDER = 0x01;
export const SOUND_DEFAULT_TRACK = 0x01;
export const SOUND_DEFAULT_VOLUME = 12;
export const SOUND_DEVICE_FLASH = 0x04;

const LIGHT_VALUES = new Map<string, number>([
  ["red:steady", 0x0011],
  ["yellow:steady", 0x0012],
  ["green:steady", 0x0013],
  ["red:blink", 0x0021],
  ["yellow:blink", 0x0022],
  ["green:blink", 0x0023],
  ["red:flash", 0x0031],
  ["yellow:flash", 0x0032],
  ["green:flash", 0x0033],
]);

export class HardwareError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HardwareError";
  }
}

type Color = "red" | "yellow" | "green" | "off";
type LightMode = "steady" | "blink" | "flash";

interface SoundOptions {
  enabled: boolean;
  soundOnly: boolean;
  durationSec: number;
  folder: number;
  track: number;
}

interface ParsedArgs {
  command: string;
  values: Map<string, string | boolean>;
}

interface LinkOptions {
  sensorPort: string;
  lightPort: string;
  baud: number;
  sensorAddr: string;
  lightAddr: string;
  threshold: number;
  above: "red" | "yellow" | "green";
  elseColor: "red" | "yellow" | "green";
  alarm: boolean;
  durationSec: number;
  pollSec: number;
  count: number;
  interval: number;
  once: boolean;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function parseIntValue(value: string | number): number {
  if (typeof value === "number") {
    return value;
  }
  const trimmed = value.trim();
  return trimmed.toLowerCase().startsWith("0x") ? Number.parseInt(trimmed, 16) : Number.parseInt(trimmed, 10);
}

export function crc16Modbus(data: Uint8Array): number {
  let crc = 0xffff;
  for (const byte of data) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x0001 ? (crc >> 1) ^ 0xa001 : crc >> 1;
    }
  }
  return crc & 0xffff;
}

export function crcBytes(data: Uint8Array): Buffer {
  const crc = crc16Modbus(data);
  return Buffer.from([crc & 0xff, (crc >> 8) & 0xff]);
}

export function buildReadRegistersFrame(address: number, func: number, start: number, count: number): Buffer {
  const payload = Buffer.alloc(6);
  payload.writeUInt8(address & 0xff, 0);
  payload.writeUInt8(func & 0xff, 1);
  payload.writeUInt16BE(start & 0xffff, 2);
  payload.writeUInt16BE(count & 0xffff, 4);
  return Buffer.concat([payload, crcBytes(payload)]);
}

export function buildWriteSingleRegisterFrame(address: number, register: number, value: number): Buffer {
  const payload = Buffer.alloc(6);
  payload.writeUInt8(address & 0xff, 0);
  payload.writeUInt8(0x06, 1);
  payload.writeUInt16BE(register & 0xffff, 2);
  payload.writeUInt16BE(value & 0xffff, 4);
  return Buffer.concat([payload, crcBytes(payload)]);
}

export function buildSoundPlayFrame(address: number, lightState: number, folder: number, track: number): Buffer {
  return buildWriteSingleRegisterFrame(address, ((lightState & 0xff) << 8) | SOUND_PLAY_COMMAND, ((folder & 0xff) << 8) | (track & 0xff));
}

export function buildSoundPlayByIndexFrame(address: number, lightState: number, trackIndex: number): Buffer {
  return buildWriteSingleRegisterFrame(address, ((lightState & 0xff) << 8) | SOUND_PLAY_BY_INDEX_COMMAND, trackIndex & 0xffff);
}

export function buildSoundStopFrame(address: number): Buffer {
  return buildWriteSingleRegisterFrame(address, SOUND_STOP_COMMAND, 0x0001);
}

export function buildSoundSetVolumeFrame(address: number, volume = SOUND_DEFAULT_VOLUME): Buffer {
  return buildWriteSingleRegisterFrame(address, SOUND_SET_VOLUME_COMMAND, volume & 0xff);
}

export function buildSoundSetDeviceFrame(address: number, device = SOUND_DEVICE_FLASH): Buffer {
  return buildWriteSingleRegisterFrame(address, SOUND_SET_DEVICE_COMMAND, device & 0xff);
}

export function verifyCrc(frame: Buffer): boolean {
  return frame.length >= 4 && crcBytes(frame.subarray(0, -2)).equals(frame.subarray(-2));
}

function signedU16(raw: number): number {
  return raw & 0x8000 ? raw - 0x10000 : raw;
}

function hexFrame(frame: Buffer): string {
  return frame.toString("hex").match(/../g)?.join(" ").toUpperCase() ?? "";
}

export function parseSensorResponse(response: Buffer): Record<string, unknown> {
  if (response.length < 11) {
    throw new HardwareError(`sensor response too short: ${hexFrame(response)}`);
  }
  if (!verifyCrc(response)) {
    throw new HardwareError(`sensor CRC mismatch: ${hexFrame(response)}`);
  }

  const address = response.readUInt8(0);
  const func = response.readUInt8(1);
  const byteCount = response.readUInt8(2);
  if (func & 0x80) {
    throw new HardwareError(`sensor returned Modbus error code ${byteCount}`);
  }
  if (byteCount < 6) {
    throw new HardwareError(`sensor byte count ${byteCount} is too small`);
  }

  const status = response.readUInt16BE(3);
  const temperatureRaw = response.readUInt16BE(5);
  const humidityRaw = response.readUInt16BE(7);
  return {
    address: `0x${address.toString(16).padStart(2, "0").toUpperCase()}`,
    function: `0x${func.toString(16).padStart(2, "0").toUpperCase()}`,
    status,
    temperature_c: Math.round((signedU16(temperatureRaw) / 10) * 10) / 10,
    humidity_rh: Math.round(humidityRaw * 10) / 10,
  };
}

export function parsePowerIndustryResponse(response: Buffer): Record<string, unknown> {
  if (response.length < 11) {
    throw new HardwareError(`sensor response too short: ${hexFrame(response)}`);
  }
  if (!verifyCrc(response)) {
    throw new HardwareError(`sensor CRC mismatch: ${hexFrame(response)}`);
  }

  const temperatureRaw = response.readUInt16BE(3);
  const humidityRaw = response.readUInt16BE(5);
  const status = response.readUInt16BE(7);
  return {
    address: `0x${response.readUInt8(0).toString(16).padStart(2, "0").toUpperCase()}`,
    function: `0x${response.readUInt8(1).toString(16).padStart(2, "0").toUpperCase()}`,
    temperature_c: Math.round(((temperatureRaw - 400) / 10) * 10) / 10,
    humidity_rh: Math.round((humidityRaw / 10) * 10) / 10,
    status,
    register_profile: "power_industry_fallback",
  };
}

function linuxDeviceCandidates(): string[] {
  if (process.platform === "win32") {
    return [];
  }
  const prefixes = ["ttyUSB", "ttyACM", "ttyCH", "ttyS", "ttyAMA", "ttyUL"];
  try {
    return readdirSync("/dev")
      .filter((name) => prefixes.some((prefix) => name.startsWith(prefix)))
      .map((name) => `/dev/${name}`)
      .sort();
  } catch {
    return [];
  }
}

export async function candidatePorts(): Promise<string[]> {
  const fallback =
    process.platform === "win32"
      ? Array.from({ length: 32 }, (_, index) => `COM${index + 1}`)
      : [
          "/dev/ttyUSB0",
          "/dev/ttyUSB1",
          "/dev/ttyACM0",
          "/dev/ttyACM1",
          "/dev/ttyCH0",
          "/dev/ttyCH1",
          "/dev/ttyS0",
          "/dev/ttyS1",
          "/dev/ttyAMA0",
        ];
  const linuxDevices = linuxDeviceCandidates();
  try {
    const serialPort = await loadSerialPortModule();
    const listed = serialPort ? (await serialPort.SerialPort.list()).map((port) => port.path).filter(Boolean) : [];
    return Array.from(new Set([...listed, ...linuxDevices, ...fallback]));
  } catch {
    return Array.from(new Set([...linuxDevices, ...fallback]));
  }
}

export async function serialPortPackageAvailable(): Promise<boolean> {
  return (await loadSerialPortModule()) !== undefined;
}

async function linuxSerialExchange(
  port: string,
  baud: number,
  frame: Buffer,
  responseSize: number,
  timeoutMs: number,
): Promise<Buffer> {
  const stty = spawnSync("stty", [
    "-F",
    port,
    String(baud),
    "cs8",
    "-parenb",
    "-cstopb",
    "-ixon",
    "-ixoff",
    "-crtscts",
    "raw",
    "-echo",
    "min",
    "0",
    "time",
    "1",
  ]);
  if (stty.status !== 0) {
    throw new HardwareError(`stty failed for ${port}: ${(stty.stderr ?? stty.error?.message ?? "").toString().trim()}`);
  }

  const fd = openSync(port, "r+");
  const chunks: Buffer[] = [];
  const temp = Buffer.alloc(256);
  const deadline = Date.now() + timeoutMs;
  try {
    writeSync(fd, frame);
    while (Date.now() < deadline) {
      const bytes = readSync(fd, temp, 0, temp.length, null);
      if (bytes > 0) {
        chunks.push(Buffer.from(temp.subarray(0, bytes)));
        const data = Buffer.concat(chunks);
        if (responseSize > 0 && data.length >= responseSize) {
          return data.subarray(0, responseSize);
        }
      } else {
        await sleep(20);
      }
    }
    return Buffer.concat(chunks);
  } finally {
    closeSync(fd);
  }
}

async function serialExchange(
  port: string,
  baud: number,
  frame: Buffer,
  responseSize: number,
  timeoutMs = 600,
): Promise<Buffer> {
  const serialPort = await loadSerialPortModule();
  if (!serialPort) {
    if (process.platform === "win32") {
      throw new HardwareError("serialport package is required for Windows COM ports");
    }
    return linuxSerialExchange(port, baud, frame, responseSize, timeoutMs);
  }

  const SerialPort: SerialPortConstructor = serialPort.SerialPort;
  return new Promise((resolve, reject) => {
    const serial = new SerialPort({
      path: port,
      baudRate: baud,
      dataBits: 8,
      parity: "none",
      stopBits: 1,
      autoOpen: false,
    });

    const chunks: Buffer[] = [];
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const finish = (error?: Error, data?: Buffer): void => {
      if (settled) {
        return;
      }
      settled = true;
      if (timer) {
        clearTimeout(timer);
      }
      const complete = (): void => {
        if (error) {
          reject(error);
        } else {
          resolve(data ?? Buffer.concat(chunks));
        }
      };
      if (serial.isOpen) {
        serial.close(() => complete());
      } else {
        complete();
      }
    };

    serial.on("error", (error) => finish(error));
    serial.on("data", (chunk: Buffer) => {
      chunks.push(chunk);
      const data = Buffer.concat(chunks);
      if (responseSize > 0 && data.length >= responseSize) {
        finish(undefined, data.subarray(0, responseSize));
      }
    });

    timer = setTimeout(() => finish(undefined, Buffer.concat(chunks)), timeoutMs);
    serial.open((openError) => {
      if (openError) {
        finish(openError);
        return;
      }
      serial.flush((flushError) => {
        if (flushError) {
          finish(flushError);
          return;
        }
        serial.write(frame, (writeError) => {
          if (writeError) {
            finish(writeError);
            return;
          }
          serial.drain((drainError) => {
            if (drainError) {
              finish(drainError);
              return;
            }
            if (responseSize <= 0) {
              setTimeout(() => finish(undefined, Buffer.alloc(0)), 80);
            }
          });
        });
      });
    });
  });
}

export function simulatedSensorResponse(address = 0x11): Buffer {
  const payload = Buffer.alloc(9);
  payload.writeUInt8(address, 0);
  payload.writeUInt8(0x03, 1);
  payload.writeUInt8(0x06, 2);
  payload.writeUInt16BE(0, 3);
  payload.writeUInt16BE(263, 5);
  payload.writeUInt16BE(55, 7);
  return Buffer.concat([payload, crcBytes(payload)]);
}

async function resolvePorts(port: string): Promise<string[]> {
  return port.toUpperCase() === "AUTO" ? candidatePorts() : [port];
}

function resolveSensorAddresses(sensorAddr: string): number[] {
  return sensorAddr.toUpperCase() === "AUTO" ? SENSOR_DEFAULT_ADDRESSES : [parseIntValue(sensorAddr)];
}

export async function readSensor(port: string, baud: number, sensorAddr: string, attempts = 2): Promise<Record<string, unknown>> {
  if (port.toUpperCase() === "SIM") {
    const parsed = parseSensorResponse(simulatedSensorResponse(resolveSensorAddresses(sensorAddr)[0]));
    return { ...parsed, ok: true, action: "read", port: "SIM", attempts: 1 };
  }

  const tried: string[] = [];
  for (const actualPort of await resolvePorts(port)) {
    for (const address of resolveSensorAddresses(sensorAddr)) {
      for (const func of SENSOR_READ_FUNCTIONS) {
        const frame = buildReadRegistersFrame(address, func, 0x0000, 3);
        for (let attempt = 1; attempt <= attempts; attempt += 1) {
          tried.push(`${actualPort}:addr=0x${address.toString(16).padStart(2, "0")}:fn=0x${func.toString(16)}:try=${attempt}`);
          try {
            const response = await serialExchange(actualPort, baud, frame, 11);
            const parsed = parseSensorResponse(response);
            return { ...parsed, ok: true, action: "read", port: actualPort, attempts: attempt };
          } catch {
            await sleep(80);
          }
        }
      }

      try {
        const fallback = buildReadRegistersFrame(address, 0x03, 0x04d9, 3);
        const response = await serialExchange(actualPort, baud, fallback, 11);
        const parsed = parsePowerIndustryResponse(response);
        return { ...parsed, ok: true, action: "read", port: actualPort, attempts };
      } catch {
        // Try the next address or port.
      }
    }
  }
  throw new HardwareError(`no sensor response; tried ${tried.slice(-12).join(", ")}`);
}

export function lightValue(color: Color, mode: LightMode): number {
  if (color === "off") {
    return LIGHT_OFF;
  }
  const value = LIGHT_VALUES.get(`${color}:${mode}`);
  if (value === undefined) {
    throw new HardwareError(`unsupported color/mode: ${color}/${mode}`);
  }
  return value;
}

async function writeLightOnce(port: string, baud: number, address: number, value: number): Promise<Buffer> {
  const frame = buildWriteSingleRegisterFrame(address, LIGHT_REGISTER, value);
  await writeFrameOnce(port, baud, frame);
  return frame;
}

async function writeFrameOnce(port: string, baud: number, frame: Buffer): Promise<void> {
  if (port.toUpperCase() === "SIM") {
    return;
  }
  const response = await serialExchange(port, baud, frame, 8, 400);
  if (response.length > 0 && !verifyCrc(response)) {
    throw new HardwareError(`light CRC mismatch: ${hexFrame(response)}`);
  }
}

export async function controlLight(
  port: string,
  baud: number,
  color: Color,
  mode: LightMode,
  count: number,
  lightAddr: string,
  interval: number,
  soundOptions: SoundOptions = {
    enabled: false,
    soundOnly: false,
    durationSec: 1,
    folder: SOUND_DEFAULT_FOLDER,
    track: SOUND_DEFAULT_TRACK,
  },
): Promise<Record<string, unknown>> {
  const address = parseIntValue(lightAddr);
  const frames: string[] = [];
  if (soundOptions.enabled) {
    const lightState = soundOptions.soundOnly || color === "off" ? SOUND_ONLY_LIGHT_STATE : lightValue(color, mode) & 0xff;
    const volumeFrame = buildSoundSetVolumeFrame(address);
    await writeFrameOnce(port, baud, volumeFrame);
    frames.push(hexFrame(volumeFrame));
    const deviceFrame = buildSoundSetDeviceFrame(address);
    await writeFrameOnce(port, baud, deviceFrame);
    frames.push(hexFrame(deviceFrame));
    const playFrame = buildSoundPlayByIndexFrame(address, lightState, soundOptions.track);
    await writeFrameOnce(port, baud, playFrame);
    frames.push(hexFrame(playFrame));
    if (port.toUpperCase() !== "SIM") {
      await sleep(Math.max(0.1, soundOptions.durationSec) * 1000);
    }
    const stopFrame = buildSoundStopFrame(address);
    await writeFrameOnce(port, baud, stopFrame);
    frames.push(hexFrame(stopFrame));
    return {
      ok: true,
      action: "alarm",
      port,
      light: soundOptions.soundOnly ? "off" : color,
      mode: soundOptions.soundOnly ? "sound" : mode,
      alarm: true,
      sound: true,
      buzzer: true,
      sound_only: soundOptions.soundOnly,
      duration_sec: soundOptions.durationSec,
      sound_folder: soundOptions.folder,
      sound_track: soundOptions.track,
      sound_method: "physical_index",
      sound_volume: SOUND_DEFAULT_VOLUME,
      sound_device: "FLASH",
      address: `0x${address.toString(16).padStart(2, "0").toUpperCase()}`,
      frames,
      attempts: 1,
      protocol_note: "YX75R-RYG independent sound alarm: set volume 12/30 with 0x06, select FLASH 0x09, play physical track 0x03, stop playback 0x16",
    };
  }
  if (mode === "steady" || color === "off") {
    frames.push(hexFrame(await writeLightOnce(port, baud, address, lightValue(color, "steady"))));
  } else {
    const activeValue = lightValue(color, mode);
    for (let index = 0; index < Math.max(1, count); index += 1) {
      frames.push(hexFrame(await writeLightOnce(port, baud, address, activeValue)));
      if (port.toUpperCase() !== "SIM") {
        await sleep(interval * 1000);
      }
      frames.push(hexFrame(await writeLightOnce(port, baud, address, LIGHT_OFF)));
      if (port.toUpperCase() !== "SIM") {
        await sleep(interval * 1000);
      }
    }
  }
  return {
    ok: true,
    action: "light",
    port,
    light: color,
    mode,
    count,
    address: `0x${address.toString(16).padStart(2, "0").toUpperCase()}`,
    frames,
    attempts: 1,
  };
}

async function linkLogic(options: LinkOptions): Promise<Record<string, unknown>> {
  const deadline = Date.now() + Math.max(1, options.durationSec) * 1000;
  let last: Record<string, unknown> | undefined;
  let loops = 0;

  while (Date.now() <= deadline) {
    loops += 1;
    const sensor = await readSensor(options.sensorPort, options.baud, options.sensorAddr);
    const temperature = Number(sensor.temperature_c);
    const chosen = temperature > options.threshold ? options.above : options.elseColor;
    const alarm = options.alarm && temperature > options.threshold;
    const light = await controlLight(
      options.lightPort,
      options.baud,
      chosen,
      alarm ? "flash" : "steady",
      options.count,
      options.lightAddr,
      options.interval,
      {
        enabled: alarm,
        soundOnly: false,
        durationSec: Math.min(3, Math.max(1, options.durationSec)),
        folder: SOUND_DEFAULT_FOLDER,
        track: SOUND_DEFAULT_TRACK,
      },
    );

    last = {
      ok: true,
      action: "link",
      threshold_c: options.threshold,
      temperature_c: sensor.temperature_c,
      humidity_rh: sensor.humidity_rh,
      light: chosen,
      alarm,
      sensor_port: sensor.port,
      light_port: light.port,
      loops,
      sensor,
      light_result: light,
    };

    if ((options.sensorPort.toUpperCase() === "SIM" && options.lightPort.toUpperCase() === "SIM") || options.once) {
      break;
    }
    await sleep(Math.max(0.5, options.pollSec) * 1000);
  }

  if (!last) {
    throw new HardwareError("link loop did not run");
  }
  return last;
}

function boolArg(value: string | boolean): boolean {
  if (typeof value === "boolean") {
    return value;
  }
  return ["1", "true", "yes", "y", "on"].includes(value.toLowerCase());
}

function parseArgs(argv: string[]): ParsedArgs {
  const [command, ...rest] = argv;
  if (!command || command === "--help" || command === "-h") {
    return { command: "help", values: new Map() };
  }
  const values = new Map<string, string | boolean>();
  for (let index = 0; index < rest.length; index += 1) {
    const token = rest[index];
    if (!token.startsWith("--")) {
      continue;
    }
    const key = token.slice(2);
    const next = rest[index + 1];
    if (!next || next.startsWith("--")) {
      values.set(key, true);
    } else {
      values.set(key, next);
      index += 1;
    }
  }
  return { command, values };
}

function str(values: Map<string, string | boolean>, key: string, fallback: string): string {
  const value = values.get(key);
  return typeof value === "string" ? value : fallback;
}

function num(values: Map<string, string | boolean>, key: string, fallback: number): number {
  const value = values.get(key);
  return typeof value === "string" ? Number(value) : fallback;
}

function flag(values: Map<string, string | boolean>, key: string, fallback = false): boolean {
  const value = values.get(key);
  if (value === undefined) {
    return fallback;
  }
  return boolArg(value);
}

function parseColor(value: string): Color {
  if (value === "red" || value === "yellow" || value === "green" || value === "off") {
    return value;
  }
  throw new HardwareError(`unsupported color: ${value}`);
}

function parseLightMode(value: string): LightMode {
  if (value === "steady" || value === "blink" || value === "flash") {
    return value;
  }
  throw new HardwareError(`unsupported light mode: ${value}`);
}

function parseSignalColor(value: string): "red" | "yellow" | "green" {
  if (value === "red" || value === "yellow" || value === "green") {
    return value;
  }
  throw new HardwareError(`unsupported signal color: ${value}`);
}

function usage(): string {
  return [
    "Usage:",
    "  current_task read --port AUTO --baud 9600 --sensor-addr AUTO",
    "  current_task light --color red|yellow|green|off --mode steady|blink|flash --count 5",
    "  current_task light --color off --sound true --sound-only true --duration-sec 3",
    "  current_task link --port AUTO --threshold 25 --above red --else green --alarm true --duration-sec 30",
    "  current_task link --sensor-port /dev/ttyUSB0 --light-port /dev/ttyUSB1 --threshold 25",
  ].join("\n");
}

export async function run(argv = process.argv.slice(2)): Promise<Record<string, unknown>> {
  const parsed = parseArgs(argv);
  const { values } = parsed;

  if (parsed.command === "help") {
    return { ok: true, action: "help", usage: usage() };
  }
  if (parsed.command === "read") {
    return readSensor(str(values, "port", "AUTO"), num(values, "baud", 9600), str(values, "sensor-addr", "AUTO"), num(values, "attempts", 2));
  }
  if (parsed.command === "light") {
    return controlLight(
      str(values, "port", "AUTO"),
      num(values, "baud", 9600),
      parseColor(str(values, "color", "")),
      parseLightMode(str(values, "mode", "steady")),
      num(values, "count", 5),
      str(values, "light-addr", "0xFF"),
      num(values, "interval", 0.35),
      {
        enabled: flag(values, "sound", false),
        soundOnly: flag(values, "sound-only", false),
        durationSec: num(values, "duration-sec", 1),
        folder: num(values, "sound-folder", SOUND_DEFAULT_FOLDER),
        track: num(values, "sound-track", SOUND_DEFAULT_TRACK),
      },
    );
  }
  if (parsed.command === "link") {
    const port = str(values, "port", "AUTO");
    return linkLogic({
      sensorPort: str(values, "sensor-port", port),
      lightPort: str(values, "light-port", port),
      baud: num(values, "baud", 9600),
      sensorAddr: str(values, "sensor-addr", "AUTO"),
      lightAddr: str(values, "light-addr", "0xFF"),
      threshold: num(values, "threshold", Number.NaN),
      above: parseSignalColor(str(values, "above", "red")),
      elseColor: parseSignalColor(str(values, "else", "green")),
      alarm: flag(values, "alarm", true),
      durationSec: num(values, "duration-sec", 30),
      pollSec: num(values, "poll-sec", 2),
      count: num(values, "count", 2),
      interval: num(values, "interval", 0.35),
      once: flag(values, "once", false),
    });
  }
  throw new HardwareError(`unsupported command: ${parsed.command}`);
}

async function main(): Promise<number> {
  try {
    const result = await run();
    console.log(JSON.stringify(result));
    return result.ok ? 0 : 2;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.log(JSON.stringify({ ok: false, error: message, action: "error" }));
    return 2;
  }
}

if (require.main === module) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.log(JSON.stringify({ ok: false, error: String(error), action: "fatal" }));
      process.exitCode = 2;
    });
}
