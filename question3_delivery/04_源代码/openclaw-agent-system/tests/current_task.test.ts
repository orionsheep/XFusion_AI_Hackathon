import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";

import { validateGeneratedCode } from "../scripts/codegen_agent";
import {
  buildReadRegistersFrame,
  buildSoundPlayByIndexFrame,
  buildSoundPlayFrame,
  buildSoundSetDeviceFrame,
  buildSoundSetVolumeFrame,
  buildSoundStopFrame,
  buildWriteSingleRegisterFrame,
  crc16Modbus,
  crcBytes,
  parseSensorResponse,
} from "../generated/current_task";

test("generated current_task source passes codegen whitelist validation", () => {
  const source = readFileSync(path.join(process.cwd(), "generated", "current_task.ts"), "utf8");
  const instruction = source.match(/ORIGINAL_INSTRUCTION:\s*"?([^\n"]+)"?/u)?.[1]?.trim();

  assert.ok(instruction, "generated source should include ORIGINAL_INSTRUCTION metadata");
  validateGeneratedCode(source, instruction);
});

test("CRC16 matches the competition hardware examples", () => {
  const examples = new Map<string, string>([
    ["FF0600C20011", "FDE4"],
    ["FF0600C20060", "3DC0"],
    ["FF06600F0101", "7247"],
    ["FF060006000C", "7C10"],
    ["FF0600090004", "4DD5"],
    ["FF0660030001", "B3D4"],
    ["FF0600160001", "BC10"],
    ["110300000003", "075B"],
    ["010300000003", "05CB"],
  ]);

  for (const [payloadHex, expectedCrcHex] of examples) {
    const crc = crc16Modbus(Buffer.from(payloadHex, "hex"));
    const lowHigh = `${(crc & 0xff).toString(16).padStart(2, "0")}${(crc >> 8)
      .toString(16)
      .padStart(2, "0")}`.toUpperCase();
    assert.equal(lowHigh, expectedCrcHex);
  }
});

test("builds sensor read and light control frames with Modbus CRC", () => {
  const read = buildReadRegistersFrame(0x11, 0x03, 0x0000, 3);
  const red = buildWriteSingleRegisterFrame(0xff, 0x00c2, 0x0011);
  const green = buildWriteSingleRegisterFrame(0xff, 0x00c2, 0x0013);

  assert.equal(read.toString("hex").match(/../g)?.join(" ").toUpperCase(), "11 03 00 00 00 03 07 5B");
  assert.equal(red.toString("hex").match(/../g)?.join(" ").toUpperCase(), "FF 06 00 C2 00 11 FD E4");
  assert.equal(green.toString("hex").match(/../g)?.join(" ").toUpperCase(), "FF 06 00 C2 00 13 7C 25");
});

test("builds independent sound alarm frames from YX75R-RYG manual", () => {
  const soundOnly = buildSoundPlayFrame(0xff, 0x60, 0x01, 0x01);
  const redFlashSound = buildSoundPlayFrame(0xff, 0x31, 0x01, 0x01);
  const volume = buildSoundSetVolumeFrame(0xff);
  const device = buildSoundSetDeviceFrame(0xff);
  const soundOnlyByIndex = buildSoundPlayByIndexFrame(0xff, 0x60, 0x01);
  const redFlashByIndex = buildSoundPlayByIndexFrame(0xff, 0x31, 0x01);
  const stop = buildSoundStopFrame(0xff);

  assert.equal(soundOnly.toString("hex").match(/../g)?.join(" ").toUpperCase(), "FF 06 60 0F 01 01 72 47");
  assert.equal(redFlashSound.toString("hex").match(/../g)?.join(" ").toUpperCase(), "FF 06 31 0F 01 01 62 BB");
  assert.equal(volume.toString("hex").match(/../g)?.join(" ").toUpperCase(), "FF 06 00 06 00 0C 7C 10");
  assert.equal(device.toString("hex").match(/../g)?.join(" ").toUpperCase(), "FF 06 00 09 00 04 4D D5");
  assert.equal(soundOnlyByIndex.toString("hex").match(/../g)?.join(" ").toUpperCase(), "FF 06 60 03 00 01 B3 D4");
  assert.equal(redFlashByIndex.toString("hex").match(/../g)?.join(" ").toUpperCase(), "FF 06 31 03 00 01 A3 28");
  assert.equal(stop.toString("hex").match(/../g)?.join(" ").toUpperCase(), "FF 06 00 16 00 01 BC 10");
});

test("parses temperature and humidity from the standard sensor response", () => {
  const payload = Buffer.from("1103060000011D004D", "hex");
  const result = parseSensorResponse(Buffer.concat([payload, crcBytes(payload)]));

  assert.equal(result.temperature_c, 28.5);
  assert.equal(result.humidity_rh, 77);
  assert.equal(result.status, 0);
});

test("SIM CLI outputs one JSON object", () => {
  const cli = path.join(process.cwd(), "dist-js", "generated", "current_task.js");
  const completed = spawnSync(process.execPath, [cli, "read", "--port", "SIM", "--sensor-addr", "0x11"], {
    cwd: process.cwd(),
    encoding: "utf8",
  });

  assert.equal(completed.status, 0, completed.stderr);
  const payload = JSON.parse(completed.stdout);
  assert.equal(payload.ok, true);
  assert.equal(payload.action, "read");
  assert.equal(payload.port, "SIM");
  assert.equal(typeof payload.temperature_c, "number");
  assert.equal(typeof payload.humidity_rh, "number");
});

test("SIM CLI supports split sensor and light ports for link mode", () => {
  const cli = path.join(process.cwd(), "dist-js", "generated", "current_task.js");
  const completed = spawnSync(
    process.execPath,
    [
      cli,
      "link",
      "--sensor-port",
      "SIM",
      "--light-port",
      "SIM",
      "--threshold",
      "25",
      "--above",
      "red",
      "--else",
      "green",
      "--once",
    ],
    {
      cwd: process.cwd(),
      encoding: "utf8",
    },
  );

  assert.equal(completed.status, 0, completed.stderr);
  const payload = JSON.parse(completed.stdout);
  assert.equal(payload.ok, true);
  assert.equal(payload.action, "link");
  assert.equal(payload.sensor_port, "SIM");
  assert.equal(payload.light_port, "SIM");
});

test("SIM CLI supports independent buzzer alarm without turning on the light", () => {
  const cli = path.join(process.cwd(), "dist-js", "generated", "current_task.js");
  const completed = spawnSync(
    process.execPath,
    [
      cli,
      "light",
      "--port",
      "SIM",
      "--color",
      "off",
      "--sound",
      "true",
      "--sound-only",
      "true",
      "--duration-sec",
      "3",
    ],
    {
      cwd: process.cwd(),
      encoding: "utf8",
    },
  );

  assert.equal(completed.status, 0, completed.stderr);
  const payload = JSON.parse(completed.stdout);
  assert.equal(payload.ok, true);
  assert.equal(payload.action, "alarm");
  assert.equal(payload.sound, true);
  assert.equal(payload.buzzer, true);
  assert.equal(payload.sound_only, true);
  assert.equal(payload.light, "off");
  assert.equal(payload.duration_sec, 3);
  assert.equal(payload.sound_method, "physical_index");
  assert.deepEqual(payload.frames, [
    "FF 06 00 06 00 0C 7C 10",
    "FF 06 00 09 00 04 4D D5",
    "FF 06 60 03 00 01 B3 D4",
    "FF 06 00 16 00 01 BC 10",
  ]);
});

test("SIM CLI can play a non-default physical alarm track", () => {
  const cli = path.join(process.cwd(), "dist-js", "generated", "current_task.js");
  const completed = spawnSync(
    process.execPath,
    [
      cli,
      "light",
      "--port",
      "SIM",
      "--color",
      "off",
      "--sound",
      "true",
      "--sound-only",
      "true",
      "--duration-sec",
      "1",
      "--sound-track",
      "2",
    ],
    {
      cwd: process.cwd(),
      encoding: "utf8",
    },
  );

  assert.equal(completed.status, 0, completed.stderr);
  const payload = JSON.parse(completed.stdout);
  assert.equal(payload.ok, true);
  assert.equal(payload.sound_track, 2);
  assert.equal(payload.frames[2], "FF 06 60 03 00 02 F3 D5");
});
