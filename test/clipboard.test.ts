import { describe, expect, test } from "bun:test";
import {
	copyTextToClipboard,
	pickClipboardCommand,
	type ClipboardCommand,
	type ClipboardRunner,
} from "../src/clipboard";

describe("pickClipboardCommand", () => {
	test("prefers wl-copy on Wayland", () => {
		expect(pickClipboardCommand({ WAYLAND_DISPLAY: "wayland-0" }, "linux")).toEqual({
			command: "wl-copy",
			args: [],
		});
	});

	test("prefers Wayland over an X11 display in the same environment", () => {
		expect(pickClipboardCommand({ WAYLAND_DISPLAY: "wayland-0", DISPLAY: ":0" }, "linux")).toEqual({
			command: "wl-copy",
			args: [],
		});
	});

	test("uses xclip on an X11 display", () => {
		expect(pickClipboardCommand({ DISPLAY: ":0" }, "linux")).toEqual({
			command: "xclip",
			args: ["-selection", "clipboard"],
		});
	});

	test("uses pbcopy on macOS without a display variable", () => {
		expect(pickClipboardCommand({}, "darwin")).toEqual({ command: "pbcopy", args: [] });
	});

	test("returns undefined when no display is set and the platform is not macOS", () => {
		expect(pickClipboardCommand({}, "linux")).toBeUndefined();
		expect(pickClipboardCommand({ WAYLAND_DISPLAY: "", DISPLAY: "" }, "linux")).toBeUndefined();
	});
});

describe("copyTextToClipboard", () => {
	test("returns false and never calls the runner when no clipboard command is available", async () => {
		let calls = 0;
		const run: ClipboardRunner = async () => {
			calls += 1;
			return true;
		};
		const copied = await copyTextToClipboard("hello", { env: {}, platform: "linux", run });
		expect(copied).toBe(false);
		expect(calls).toBe(0);
	});

	test("passes the picked Wayland command and the text to the runner and returns true", async () => {
		const calls: Array<{ command: ClipboardCommand; text: string }> = [];
		const run: ClipboardRunner = async (command, text) => {
			calls.push({ command, text });
			return true;
		};
		const copied = await copyTextToClipboard("copy me", {
			env: { WAYLAND_DISPLAY: "wayland-0" },
			platform: "linux",
			run,
		});
		expect(copied).toBe(true);
		expect(calls).toEqual([
			{ command: { command: "wl-copy", args: [] }, text: "copy me" },
		]);
	});

	test("passes the picked X11 command with its selection arguments", async () => {
		const commands: ClipboardCommand[] = [];
		const run: ClipboardRunner = async (command) => {
			commands.push(command);
			return true;
		};
		const copied = await copyTextToClipboard("x11 text", { env: { DISPLAY: ":0" }, platform: "linux", run });
		expect(copied).toBe(true);
		expect(commands).toEqual([{ command: "xclip", args: ["-selection", "clipboard"] }]);
	});

	test("returns the runner's false result and selects pbcopy on macOS", async () => {
		const commands: ClipboardCommand[] = [];
		const run: ClipboardRunner = async (command) => {
			commands.push(command);
			return false;
		};
		const copied = await copyTextToClipboard("mac text", { env: {}, platform: "darwin", run });
		expect(copied).toBe(false);
		expect(commands).toEqual([{ command: "pbcopy", args: [] }]);
	});

	test("returns false instead of throwing when the runner rejects", async () => {
		const run: ClipboardRunner = async () => {
			throw new Error("runner failed");
		};
		const copied = await copyTextToClipboard("text", { env: { WAYLAND_DISPLAY: "wayland-0" }, run });
		expect(copied).toBe(false);
	});
});
