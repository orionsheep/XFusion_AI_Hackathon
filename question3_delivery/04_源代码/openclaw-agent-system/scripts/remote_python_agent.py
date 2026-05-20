#!/usr/bin/env python3
import argparse
import json
import os
import select
import sys
import termios
import time


SENSOR_DEFAULT_ADDRESSES = [0x11, 0x01]
SENSOR_READ_FUNCTIONS = [0x03, 0x04]
LIGHT_REGISTER = 0x00C2
LIGHT_OFF = 0x0060
SOUND_PLAY_BY_INDEX_COMMAND = 0x03
SOUND_SET_VOLUME_COMMAND = 0x06
SOUND_SET_DEVICE_COMMAND = 0x09
SOUND_PLAY_COMMAND = 0x0F
SOUND_STOP_COMMAND = 0x16
SOUND_ONLY_LIGHT_STATE = 0x60
SOUND_DEFAULT_FOLDER = 0x01
SOUND_DEFAULT_TRACK = 0x01
SOUND_DEFAULT_VOLUME = 12
SOUND_DEVICE_FLASH = 0x04
LIGHT_VALUES = {
    ("red", "steady"): 0x0011,
    ("yellow", "steady"): 0x0012,
    ("green", "steady"): 0x0013,
    ("red", "blink"): 0x0021,
    ("yellow", "blink"): 0x0022,
    ("green", "blink"): 0x0023,
    ("red", "flash"): 0x0031,
    ("yellow", "flash"): 0x0032,
    ("green", "flash"): 0x0033,
}
BAUDS = {
    4800: termios.B4800,
    9600: termios.B9600,
    19200: termios.B19200,
    38400: termios.B38400,
}


class HardwareError(Exception):
    pass


def parse_int(value):
    text = str(value).strip()
    return int(text, 16) if text.lower().startswith("0x") else int(text)


def crc16_modbus(data):
    crc = 0xFFFF
    for byte in data:
        crc ^= byte
        for _ in range(8):
            crc = ((crc >> 1) ^ 0xA001) if (crc & 1) else (crc >> 1)
    return crc & 0xFFFF


def crc_bytes(data):
    crc = crc16_modbus(data)
    return bytes([crc & 0xFF, (crc >> 8) & 0xFF])


def hex_frame(frame):
    return " ".join(f"{byte:02X}" for byte in frame)


def verify_crc(frame):
    return len(frame) >= 4 and crc_bytes(frame[:-2]) == frame[-2:]


def build_read_frame(address, func, start, count):
    payload = bytes([
        address & 0xFF,
        func & 0xFF,
        (start >> 8) & 0xFF,
        start & 0xFF,
        (count >> 8) & 0xFF,
        count & 0xFF,
    ])
    return payload + crc_bytes(payload)


def build_write_frame(address, register, value):
    payload = bytes([
        address & 0xFF,
        0x06,
        (register >> 8) & 0xFF,
        register & 0xFF,
        (value >> 8) & 0xFF,
        value & 0xFF,
    ])
    return payload + crc_bytes(payload)


def build_sound_play_frame(address, light_state, folder, track):
    return build_write_frame(address, ((light_state & 0xFF) << 8) | SOUND_PLAY_COMMAND, ((folder & 0xFF) << 8) | (track & 0xFF))


def build_sound_play_by_index_frame(address, light_state, track_index):
    return build_write_frame(address, ((light_state & 0xFF) << 8) | SOUND_PLAY_BY_INDEX_COMMAND, track_index & 0xFFFF)


def build_sound_stop_frame(address):
    return build_write_frame(address, SOUND_STOP_COMMAND, 0x0001)


def build_sound_set_volume_frame(address, volume=SOUND_DEFAULT_VOLUME):
    return build_write_frame(address, SOUND_SET_VOLUME_COMMAND, volume & 0xFF)


def build_sound_set_device_frame(address, device=SOUND_DEVICE_FLASH):
    return build_write_frame(address, SOUND_SET_DEVICE_COMMAND, device & 0xFF)


def signed_u16(raw):
    return raw - 0x10000 if raw & 0x8000 else raw


def parse_sensor_response(response):
    if len(response) < 11:
        raise HardwareError(f"sensor response too short: {hex_frame(response)}")
    if not verify_crc(response):
        raise HardwareError(f"sensor CRC mismatch: {hex_frame(response)}")
    func = response[1]
    byte_count = response[2]
    if func & 0x80:
        raise HardwareError(f"sensor returned Modbus error code {byte_count}")
    if byte_count < 6:
        raise HardwareError(f"sensor byte count {byte_count} is too small")
    status = int.from_bytes(response[3:5], "big")
    temperature_raw = int.from_bytes(response[5:7], "big")
    humidity_raw = int.from_bytes(response[7:9], "big")
    return {
        "address": f"0x{response[0]:02X}",
        "function": f"0x{func:02X}",
        "status": status,
        "temperature_c": round(signed_u16(temperature_raw) / 10, 1),
        "humidity_rh": round(humidity_raw / 10, 1),
    }


def parse_power_industry_response(response):
    if len(response) < 11:
        raise HardwareError(f"sensor response too short: {hex_frame(response)}")
    if not verify_crc(response):
        raise HardwareError(f"sensor CRC mismatch: {hex_frame(response)}")
    temperature_raw = int.from_bytes(response[3:5], "big")
    humidity_raw = int.from_bytes(response[5:7], "big")
    status = int.from_bytes(response[7:9], "big")
    return {
        "address": f"0x{response[0]:02X}",
        "function": f"0x{response[1]:02X}",
        "temperature_c": round((temperature_raw - 400) / 10, 1),
        "humidity_rh": round(humidity_raw / 10, 1),
        "status": status,
        "register_profile": "power_industry_fallback",
    }


def configure(fd, baud):
    if baud not in BAUDS:
        raise HardwareError(f"unsupported baud: {baud}")
    attrs = termios.tcgetattr(fd)
    attrs[0] &= ~(
        termios.IGNBRK
        | termios.BRKINT
        | termios.PARMRK
        | termios.ISTRIP
        | termios.INLCR
        | termios.IGNCR
        | termios.ICRNL
        | termios.IXON
        | termios.IXOFF
    )
    attrs[1] &= ~termios.OPOST
    attrs[2] &= ~(termios.CSIZE | termios.PARENB | termios.CSTOPB | termios.CRTSCTS)
    attrs[2] |= termios.CS8 | termios.CREAD | termios.CLOCAL
    attrs[3] &= ~(termios.ECHO | termios.ECHONL | termios.ICANON | termios.ISIG | termios.IEXTEN)
    attrs[4] = BAUDS[baud]
    attrs[5] = BAUDS[baud]
    attrs[6][termios.VMIN] = 0
    attrs[6][termios.VTIME] = 1
    termios.tcsetattr(fd, termios.TCSANOW, attrs)
    termios.tcflush(fd, termios.TCIOFLUSH)


def serial_exchange(port, baud, frame, response_size, timeout=0.6):
    fd = os.open(port, os.O_RDWR | os.O_NOCTTY | os.O_NONBLOCK)
    try:
        configure(fd, baud)
        os.write(fd, frame)
        termios.tcdrain(fd)
        chunks = []
        deadline = time.time() + timeout
        while time.time() < deadline:
            readable, _, _ = select.select([fd], [], [], max(0, deadline - time.time()))
            if not readable:
                break
            data = os.read(fd, 256)
            if data:
                chunks.append(data)
                if response_size and sum(len(chunk) for chunk in chunks) >= response_size:
                    joined = b"".join(chunks)
                    return joined[:response_size]
        return b"".join(chunks)
    finally:
        os.close(fd)


def resolve_addresses(value):
    return SENSOR_DEFAULT_ADDRESSES if str(value).upper() == "AUTO" else [parse_int(value)]


def read_sensor(args):
    tried = []
    for address in resolve_addresses(args.sensor_addr):
        for func in SENSOR_READ_FUNCTIONS:
            frame = build_read_frame(address, func, 0x0000, 3)
            for attempt in range(1, args.attempts + 1):
                tried.append(f"{args.port}:addr=0x{address:02X}:fn=0x{func:02X}:try={attempt}")
                try:
                    response = serial_exchange(args.port, args.baud, frame, 11)
                    parsed = parse_sensor_response(response)
                    parsed.update({"ok": True, "action": "read", "port": args.port, "attempts": attempt})
                    return parsed
                except Exception:
                    time.sleep(0.08)
        try:
            frame = build_read_frame(address, 0x03, 0x04D9, 3)
            response = serial_exchange(args.port, args.baud, frame, 11)
            parsed = parse_power_industry_response(response)
            parsed.update({"ok": True, "action": "read", "port": args.port, "attempts": args.attempts})
            return parsed
        except Exception:
            pass
    raise HardwareError(f"no sensor response; tried {', '.join(tried[-12:])}")


def light_value(color, mode):
    if color == "off":
        return LIGHT_OFF
    key = (color, mode)
    if key not in LIGHT_VALUES:
        raise HardwareError(f"unsupported color/mode: {color}/{mode}")
    return LIGHT_VALUES[key]


def write_frame_once(port, baud, frame):
    response = serial_exchange(port, baud, frame, 8, 0.45)
    if response and not verify_crc(response):
        raise HardwareError(f"light CRC mismatch: {hex_frame(response)}")
    return response


def write_light_once(port, baud, address, value):
    frame = build_write_frame(address, LIGHT_REGISTER, value)
    response = write_frame_once(port, baud, frame)
    return frame, response


def control_light(args):
    address = parse_int(args.light_addr)
    frames = []
    responses = []
    if getattr(args, "sound", False):
        light_state = SOUND_ONLY_LIGHT_STATE if getattr(args, "sound_only", False) or args.color == "off" else (light_value(args.color, args.mode) & 0xFF)
        frame = build_sound_set_volume_frame(address)
        response = write_frame_once(args.port, args.baud, frame)
        frames.append(hex_frame(frame))
        if response:
            responses.append(hex_frame(response))
        frame = build_sound_set_device_frame(address)
        response = write_frame_once(args.port, args.baud, frame)
        frames.append(hex_frame(frame))
        if response:
            responses.append(hex_frame(response))
        frame = build_sound_play_by_index_frame(address, light_state, args.sound_track)
        response = write_frame_once(args.port, args.baud, frame)
        frames.append(hex_frame(frame))
        if response:
            responses.append(hex_frame(response))
        time.sleep(max(0.1, args.duration_sec))
        frame = build_sound_stop_frame(address)
        response = write_frame_once(args.port, args.baud, frame)
        frames.append(hex_frame(frame))
        if response:
            responses.append(hex_frame(response))
        return {
            "ok": True,
            "action": "alarm",
            "port": args.port,
            "light": "off" if args.sound_only else args.color,
            "mode": "sound" if args.sound_only else args.mode,
            "alarm": True,
            "sound": True,
            "buzzer": True,
            "sound_only": args.sound_only,
            "duration_sec": args.duration_sec,
            "sound_folder": args.sound_folder,
            "sound_track": args.sound_track,
            "sound_method": "physical_index",
            "sound_volume": SOUND_DEFAULT_VOLUME,
            "sound_device": "FLASH",
            "address": f"0x{address:02X}",
            "frames": frames,
            "responses": responses,
            "attempts": 1,
            "protocol_note": "YX75R-RYG independent sound alarm: set volume 12/30 with 0x06, select FLASH 0x09, play physical track 0x03, stop playback 0x16",
        }
    if args.color == "off" or args.mode == "steady":
        frame, response = write_light_once(args.port, args.baud, address, light_value(args.color, "steady"))
        frames.append(hex_frame(frame))
        if response:
            responses.append(hex_frame(response))
    else:
        active_value = light_value(args.color, args.mode)
        for _ in range(max(1, args.count)):
            frame, response = write_light_once(args.port, args.baud, address, active_value)
            frames.append(hex_frame(frame))
            if response:
                responses.append(hex_frame(response))
            time.sleep(args.interval)
            frame, response = write_light_once(args.port, args.baud, address, LIGHT_OFF)
            frames.append(hex_frame(frame))
            if response:
                responses.append(hex_frame(response))
            time.sleep(args.interval)
    return {
        "ok": True,
        "action": "light",
        "port": args.port,
        "light": args.color,
        "mode": args.mode,
        "count": args.count,
        "address": f"0x{address:02X}",
        "frames": frames,
        "responses": responses,
        "attempts": 1,
    }


def link(args):
    sensor_args = argparse.Namespace(port=args.sensor_port, baud=args.baud, sensor_addr=args.sensor_addr, attempts=2)
    light_args = argparse.Namespace(
        port=args.light_port,
        baud=args.baud,
        color="off",
        mode="steady",
        count=args.count,
        light_addr=args.light_addr,
        interval=args.interval,
        sound=False,
        sound_only=False,
        duration_sec=1,
        sound_folder=SOUND_DEFAULT_FOLDER,
        sound_track=SOUND_DEFAULT_TRACK,
    )
    sensor = read_sensor(sensor_args)
    temperature = float(sensor["temperature_c"])
    chosen = args.above if temperature > args.threshold else args.else_color
    alarm = bool(args.alarm and temperature > args.threshold)
    light_args.color = chosen
    light_args.mode = "flash" if alarm else "steady"
    light_args.sound = alarm
    light_args.duration_sec = min(3, max(1, args.duration_sec))
    light_result = control_light(light_args)
    return {
        "ok": True,
        "action": "link",
        "threshold_c": args.threshold,
        "temperature_c": sensor["temperature_c"],
        "humidity_rh": sensor["humidity_rh"],
        "light": chosen,
        "alarm": alarm,
        "sensor_port": sensor["port"],
        "light_port": light_result["port"],
        "loops": 1,
        "sensor": sensor,
        "light_result": light_result,
    }


def build_parser():
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="command", required=True)

    read = sub.add_parser("read")
    read.add_argument("--port", required=True)
    read.add_argument("--baud", type=int, default=9600)
    read.add_argument("--sensor-addr", default="AUTO")
    read.add_argument("--attempts", type=int, default=2)

    light = sub.add_parser("light")
    light.add_argument("--port", required=True)
    light.add_argument("--baud", type=int, default=9600)
    light.add_argument("--color", choices=["red", "yellow", "green", "off"], required=True)
    light.add_argument("--mode", choices=["steady", "blink", "flash"], default="steady")
    light.add_argument("--count", type=int, default=5)
    light.add_argument("--light-addr", default="0xFF")
    light.add_argument("--interval", type=float, default=0.35)
    light.add_argument("--sound", default="false")
    light.add_argument("--sound-only", default="false")
    light.add_argument("--duration-sec", type=float, default=1)
    light.add_argument("--sound-folder", type=int, default=SOUND_DEFAULT_FOLDER)
    light.add_argument("--sound-track", type=int, default=SOUND_DEFAULT_TRACK)

    linked = sub.add_parser("link")
    linked.add_argument("--sensor-port", required=True)
    linked.add_argument("--light-port", required=True)
    linked.add_argument("--baud", type=int, default=9600)
    linked.add_argument("--sensor-addr", default="AUTO")
    linked.add_argument("--light-addr", default="0xFF")
    linked.add_argument("--threshold", type=float, required=True)
    linked.add_argument("--above", choices=["red", "yellow", "green"], default="red")
    linked.add_argument("--else", dest="else_color", choices=["red", "yellow", "green"], default="green")
    linked.add_argument("--alarm", default="true")
    linked.add_argument("--count", type=int, default=2)
    linked.add_argument("--interval", type=float, default=0.35)
    linked.add_argument("--duration-sec", type=float, default=30)
    linked.add_argument("--once", action="store_true")
    return parser


def bool_value(value):
    return str(value).lower() in {"1", "true", "yes", "y", "on"}


def main():
    parser = build_parser()
    args = parser.parse_args()
    try:
        if args.command == "read":
            result = read_sensor(args)
        elif args.command == "light":
            args.sound = bool_value(args.sound)
            args.sound_only = bool_value(args.sound_only)
            result = control_light(args)
        elif args.command == "link":
            args.alarm = bool_value(args.alarm)
            result = link(args)
        else:
            raise HardwareError(f"unsupported command: {args.command}")
        print(json.dumps(result, ensure_ascii=False))
        return 0 if result.get("ok") else 2
    except Exception as error:
        print(json.dumps({"ok": False, "action": "error", "error": str(error)}, ensure_ascii=False))
        return 2


if __name__ == "__main__":
    sys.exit(main())
