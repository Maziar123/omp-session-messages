import { describe, expect, test } from "bun:test";
import { DEFAULT_VISIBLE_ROWS, createMessagesOverlay } from "../src/overlay.ts";
import type { MessagesOverlayOptions, OverlayView } from "../src/overlay.ts";
import type { MyMessage } from "../src/session-messages.ts";

const HINT = "↑↓ move · PgUp/PgDn page · g/G ends · Enter paste · c copy · q close";
const ANSI = /\x1b\[[0-9;]*m/g;

interface Harness {
	readonly overlay: OverlayView;
	readonly pasted: string[];
	readonly copied: string[];
	readonly counters: { renders: number; closes: number };
}

interface HarnessOptions {
	readonly visibleRows?: number;
	readonly theme?: MessagesOverlayOptions["theme"];
	readonly copy?: (text: string) => Promise<boolean>;
}

function visible(text: string): string {
	return text.replace(ANSI, "");
}

function bodyRows(view: OverlayView, width = 80): string[] {
	return view.render(width).slice(3);
}

function makeMessages(count: number): MyMessage[] {
	return Array.from({ length: count }, (_, index) => ({
		kind: "user" as const,
		text: `prompt ${index + 1}`,
		timestamp: `2026-01-02T10:00:${index.toString().padStart(2, "0")}`,
	}));
}

function createHarness(messages: readonly MyMessage[], overrides: HarnessOptions = {}): Harness {
	const counters = { renders: 0, closes: 0 };
	const pasted: string[] = [];
	const copied: string[] = [];
	const overlay = createMessagesOverlay({
		messages,
		host: {
			requestRender(): void {
				counters.renders += 1;
			},
		},
		theme: overrides.theme,
		visibleRows: overrides.visibleRows,
		onPaste(text): void {
			pasted.push(text);
		},
		onCopy(text): Promise<boolean> {
			copied.push(text);
			return overrides.copy === undefined ? Promise.resolve(true) : overrides.copy(text);
		},
		onClose(): void {
			counters.closes += 1;
		},
	});
	return { overlay, pasted, copied, counters };
}

async function flush(): Promise<void> {
	await Promise.resolve();
	await Promise.resolve();
}

describe("createMessagesOverlay", () => {
	test("starts on the newest prompt and renders title, hint, and ordered rows", () => {
		const h = createHarness(makeMessages(3));
		const lines = h.overlay.render(80);

		expect(lines.length).toBe(6);
		expect(visible(lines[0] ?? "")).toBe("My messages — this chat · 3 prompts");
		expect(lines[1]).toBe(HINT);
		expect(lines[2]).toBe("");
		expect(visible(lines[3] ?? "")).toBe("  1. 10:00:00 prompt 1");
		expect(visible(lines[4] ?? "")).toBe("  2. 10:00:01 prompt 2");
		expect(visible(lines[5] ?? "")).toBe("› 3. 10:00:02 prompt 3");
	});

	test("defaults the window to DEFAULT_VISIBLE_ROWS rows around the newest prompt", () => {
		const h = createHarness(makeMessages(30));
		const rows = bodyRows(h.overlay);

		expect(rows.length).toBe(DEFAULT_VISIBLE_ROWS);
		expect(visible(rows[0] ?? "")).toBe("  19. 10:00:18 prompt 19");
		expect(visible(rows[rows.length - 1] ?? "")).toBe("› 30. 10:00:29 prompt 30");
	});

	test("moves the selection up and down and scrolls the window at its edges", () => {
		const h = createHarness(makeMessages(5), { visibleRows: 3 });
		expect(visible(bodyRows(h.overlay).at(0) ?? "")).toBe("  3. 10:00:02 prompt 3");
		expect(visible(bodyRows(h.overlay).at(2) ?? "")).toBe("› 5. 10:00:04 prompt 5");

		h.overlay.handleInput("\x1b[A");
		expect(visible(bodyRows(h.overlay).at(1) ?? "")).toBe("› 4. 10:00:03 prompt 4");

		h.overlay.handleInput("\x1bOA");
		h.overlay.handleInput("k");
		const scrolled = bodyRows(h.overlay);
		expect(visible(scrolled.at(0) ?? "")).toBe("› 2. 10:00:01 prompt 2");
		expect(visible(scrolled.at(1) ?? "")).toBe("  3. 10:00:02 prompt 3");

		h.overlay.handleInput("j");
		h.overlay.handleInput("\x1bOB");
		h.overlay.handleInput("\x1b[B");
		const bottom = bodyRows(h.overlay);
		expect(visible(bottom.at(0) ?? "")).toBe("  3. 10:00:02 prompt 3");
		expect(visible(bottom.at(2) ?? "")).toBe("› 5. 10:00:04 prompt 5");
		expect(h.counters.renders).toBe(6);
	});

	test("pages the window and jumps to the ends", () => {
		const h = createHarness(makeMessages(20), { visibleRows: 5 });
		expect(visible(bodyRows(h.overlay).at(0) ?? "")).toBe("  16. 10:00:15 prompt 16");

		h.overlay.handleInput("\x1b[5~");
		const pagedUp = bodyRows(h.overlay);
		expect(visible(pagedUp.at(0) ?? "")).toBe("  11. 10:00:10 prompt 11");
		expect(visible(pagedUp.at(4) ?? "")).toBe("› 15. 10:00:14 prompt 15");

		h.overlay.handleInput("\x1b[6~");
		const pagedDown = bodyRows(h.overlay);
		expect(visible(pagedDown.at(0) ?? "")).toBe("  16. 10:00:15 prompt 16");
		expect(visible(pagedDown.at(4) ?? "")).toBe("› 20. 10:00:19 prompt 20");

		h.overlay.handleInput("\x1b[1~");
		expect(visible(bodyRows(h.overlay).at(0) ?? "")).toBe("› 1. 10:00:00 prompt 1");

		h.overlay.handleInput("G");
		expect(visible(bodyRows(h.overlay).at(4) ?? "")).toBe("› 20. 10:00:19 prompt 20");

		h.overlay.handleInput("g");
		expect(visible(bodyRows(h.overlay).at(0) ?? "")).toBe("› 1. 10:00:00 prompt 1");

		const renders = h.counters.renders;
		h.overlay.handleInput("\x1b[5~");
		expect(h.counters.renders).toBe(renders);
	});

	test("pastes the selected prompt's full text on Enter", () => {
		const h = createHarness([
			{ kind: "user", text: "older prompt" },
			{ kind: "skill", text: "/skill:demo one\nsecond line\nthird line" },
		]);

		h.overlay.handleInput("\r");
		expect(h.pasted).toEqual(["/skill:demo one\nsecond line\nthird line"]);

		h.overlay.handleInput("\x1b[A");
		h.overlay.handleInput("\n");
		expect(h.pasted).toEqual(["/skill:demo one\nsecond line\nthird line", "older prompt"]);
		expect(h.counters.renders).toBe(1);
	});

	test("copies on c and y and reports the copied number in the title", async () => {
		const h = createHarness(makeMessages(3));
		h.overlay.handleInput("c");
		expect(h.copied).toEqual(["prompt 3"]);
		expect(visible(h.overlay.render(80)[0] ?? "")).toBe("My messages — this chat · 3 prompts");

		await flush();
		expect(visible(h.overlay.render(80)[0] ?? "")).toBe(
			"My messages — this chat · 3 prompts · Copied #3",
		);

		h.overlay.handleInput("\x1b[A");
		h.overlay.handleInput("y");
		expect(h.copied).toEqual(["prompt 3", "prompt 2"]);
		await flush();
		expect(visible(h.overlay.render(80)[0] ?? "")).toBe(
			"My messages — this chat · 3 prompts · Copied #2",
		);
	});

	test("reports Clipboard unavailable when the copy resolves false", async () => {
		const h = createHarness(makeMessages(2), { copy: () => Promise.resolve(false) });
		h.overlay.handleInput("c");
		await flush();
		expect(visible(h.overlay.render(80)[0] ?? "")).toBe(
			"My messages — this chat · 2 prompts · Clipboard unavailable",
		);
		expect(h.counters.renders).toBe(1);
	});

	test("reports Clipboard unavailable when the copy rejects", async () => {
		const h = createHarness(makeMessages(1), { copy: () => Promise.reject(new Error("no clipboard")) });
		h.overlay.handleInput("y");
		await flush();
		expect(visible(h.overlay.render(80)[0] ?? "")).toBe(
			"My messages — this chat · 1 prompts · Clipboard unavailable",
		);
	});

	test("closes on q, Q, and a lone escape", () => {
		const h = createHarness(makeMessages(2));
		h.overlay.handleInput("q");
		h.overlay.handleInput("Q");
		h.overlay.handleInput("\x1b");
		expect(h.counters.closes).toBe(3);
		expect(h.counters.renders).toBe(0);
	});

	test("ignores unknown input without changing state or repainting", () => {
		const h = createHarness(makeMessages(3));
		const before = h.overlay.render(80);

		for (const data of ["z", "\x1bOP", "\x1b[2~", "c\r"]) {
			h.overlay.handleInput(data);
		}

		expect(h.counters.renders).toBe(0);
		expect(h.overlay.render(80)).toEqual(before);
		expect(h.pasted).toEqual([]);
		expect(h.copied).toEqual([]);
		expect(h.counters.closes).toBe(0);
	});

	test("truncates rows to the available width with a trailing ellipsis", () => {
		const h = createHarness([
			{ kind: "user", text: "one very long prompt that cannot possibly fit", timestamp: "2026-01-02T10:00:00" },
		]);
		const rows = bodyRows(h.overlay, 12);

		expect(rows.length).toBe(1);
		expect(visible(rows[0] ?? "").length).toBeLessThanOrEqual(12);
		expect(visible(rows[0] ?? "").endsWith("…")).toBe(true);
	});

	test("applies the theme after truncating, counting only visible columns", () => {
		const theme = {
			bold: (text: string): string => `\x1b[1m${text}\x1b[0m`,
			inverse: (text: string): string => `\x1b[7m${text}\x1b[0m`,
		};
		const h = createHarness(
			[
				{ kind: "user", text: "one very long prompt that cannot possibly fit", timestamp: "2026-01-02T10:00:00" },
			],
			{ theme },
		);
		const lines = h.overlay.render(12);

		expect(lines[0]).toStartWith("\x1b[1mMy messages — this chat · 1 prompts");
		expect(lines[0]).toEndWith("\x1b[0m");
		for (const row of lines.slice(3)) {
			expect(visible(row).length).toBeLessThanOrEqual(12);
		}
		expect(lines[3]).toStartWith("\x1b[7m› ");
	});

	test("collapses whitespace and marks further lines", () => {
		const h = createHarness([
			{ kind: "user", text: "  spaced   out  ", timestamp: "2026-01-02T10:00:00" },
			{ kind: "user", text: "one\ntwo\nthree", timestamp: "2026-01-02T10:00:01" },
		]);
		const rows = bodyRows(h.overlay);

		expect(visible(rows[0] ?? "")).toBe("  1. 10:00:00 spaced out");
		expect(visible(rows[1] ?? "")).toBe("› 2. 10:00:01 one ⏎+2");
	});

	test("renders ??:??:?? for missing and unparsable timestamps", () => {
		const h = createHarness([
			{ kind: "user", text: "missing" },
			{ kind: "user", text: "unparsable", timestamp: "not-a-date" },
		]);
		const rows = bodyRows(h.overlay);

		expect(visible(rows[0] ?? "")).toBe("  1. ??:??:?? missing");
		expect(visible(rows[1] ?? "")).toBe("› 2. ??:??:?? unparsable");
	});

	test("shows the empty state and ignores every key except close", () => {
		const h = createHarness([]);

		expect(h.overlay.render(80)).toEqual(["No prompts in this chat yet."]);

		for (const data of ["\x1b[A", "\x1b[B", "\x1b[5~", "g", "G", "c", "\r", "z"]) {
			h.overlay.handleInput(data);
		}
		expect(h.counters.renders).toBe(0);
		expect(h.counters.closes).toBe(0);
		expect(h.pasted).toEqual([]);
		expect(h.copied).toEqual([]);

		h.overlay.handleInput("q");
		expect(h.counters.closes).toBe(1);
	});
});
