import type { MyMessage } from "./session-messages.ts";

/** The host the overlay repaints through after every state change. */
export interface OverlayHost {
	requestRender(): void;
}

/** Optional styling hooks; without them the overlay renders plain text. */
export interface OverlayTheme {
	bold?(text: string): string;
	inverse?(text: string): string;
	dim?(text: string): string;
}

export interface MessagesOverlayOptions {
	readonly messages: readonly MyMessage[];
	readonly host: OverlayHost;
	readonly theme?: OverlayTheme;
	readonly visibleRows?: number;
	readonly onPaste: (text: string) => void;
	readonly onCopy: (text: string) => Promise<boolean>;
	readonly onClose: () => void;
}

export interface OverlayView {
	render(width: number): string[];
	handleInput(data: string): void;
	dispose(): void;
}

export const DEFAULT_VISIBLE_ROWS = 12;

const TITLE = "My messages — this chat";
const HINT = "↑↓ move · PgUp/PgDn page · g/G ends · Enter paste · c copy · q close";
const EMPTY = "No prompts in this chat yet.";
const UNKNOWN_TIME = "??:??:??";
const ESC = "\x1b";

const KEY_UP = ["\x1b[A", "\x1bOA", "k"];
const KEY_DOWN = ["\x1b[B", "\x1bOB", "j"];
const KEY_PAGE_UP = "\x1b[5~";
const KEY_PAGE_DOWN = "\x1b[6~";
const KEY_HOME = ["\x1b[H", "\x1b[1~", "g"];
const KEY_END = ["\x1b[F", "\x1b[4~", "G"];

function includesAny(keys: readonly string[], data: string): boolean {
	return keys.some((key) => key === data);
}

function padTwo(value: number): string {
	return value.toString().padStart(2, "0");
}

/** An ISO timestamp as local `HH:MM:SS`; a missing or unparsable one stays `??:??:??`. */
function formatTimestamp(timestamp: string | undefined): string {
	if (timestamp === undefined) return UNKNOWN_TIME;
	const parsed = new Date(timestamp);
	if (Number.isNaN(parsed.getTime())) return UNKNOWN_TIME;
	return `${padTwo(parsed.getHours())}:${padTwo(parsed.getMinutes())}:${padTwo(parsed.getSeconds())}`;
}

/** The row text: the prompt's first line, whitespace collapsed, and the count of further lines. */
function summarizePrompt(text: string): { text: string; extraLines: number } {
	const lines = text.split("\n");
	const firstLine = (lines[0] ?? "").replace(/\s+/g, " ").trim();
	return { text: firstLine, extraLines: Math.max(0, lines.length - 1) };
}

/** Cut plain text to `width` visible columns, marking the cut with a trailing ellipsis. */
function truncateToWidth(text: string, width: number): string {
	if (width <= 0) return "";
	if (text.length <= width) return text;
	if (width === 1) return "…";
	return `${text.slice(0, width - 1)}…`;
}

export function createMessagesOverlay(options: MessagesOverlayOptions): OverlayView {
	const { messages, host, theme, onPaste, onCopy, onClose } = options;
	const visibleRows = Math.max(1, Math.floor(options.visibleRows ?? DEFAULT_VISIBLE_ROWS));
	const count = messages.length;

	let selected = count - 1;
	let windowStart = Math.max(0, count - visibleRows);
	let status: string | undefined;

	/** Keep the selection inside the window, sliding the window when it leaves. */
	const revealSelection = (): void => {
		if (selected < windowStart) windowStart = selected;
		if (selected >= windowStart + visibleRows) windowStart = selected - visibleRows + 1;
		const maxStart = Math.max(0, count - visibleRows);
		if (windowStart > maxStart) windowStart = maxStart;
		if (windowStart < 0) windowStart = 0;
	};

	const setSelection = (next: number): void => {
		const clamped = Math.min(count - 1, Math.max(0, next));
		if (clamped === selected) return;
		selected = clamped;
		revealSelection();
		host.requestRender();
	};

	/** Move the window one page and carry the selection with it, so a pager step keeps its row. */
	const page = (direction: 1 | -1): void => {
		const maxStart = Math.max(0, count - visibleRows);
		const nextStart = Math.min(maxStart, Math.max(0, windowStart + direction * visibleRows));
		const shift = nextStart - windowStart;
		if (shift === 0) return;
		windowStart = nextStart;
		selected = Math.min(count - 1, Math.max(0, selected + shift));
		host.requestRender();
	};

	const copySelected = (): void => {
		const message = messages[selected];
		if (message === undefined) return;
		const number = selected + 1;
		void Promise.resolve(onCopy(message.text)).then(
			(copied) => {
				status = copied ? `Copied #${number}` : "Clipboard unavailable";
				host.requestRender();
			},
			() => {
				status = "Clipboard unavailable";
				host.requestRender();
			},
		);
	};

	const handleInput = (data: string): void => {
		if (data === "q" || data === "Q" || data === ESC) {
			onClose();
			return;
		}
		if (count === 0) return;

		if (includesAny(KEY_UP, data)) {
			setSelection(selected - 1);
			return;
		}
		if (includesAny(KEY_DOWN, data)) {
			setSelection(selected + 1);
			return;
		}
		if (data === KEY_PAGE_UP) {
			page(-1);
			return;
		}
		if (data === KEY_PAGE_DOWN) {
			page(1);
			return;
		}
		if (includesAny(KEY_HOME, data)) {
			setSelection(0);
			return;
		}
		if (includesAny(KEY_END, data)) {
			setSelection(count - 1);
			return;
		}
		if (data === "\r" || data === "\n") {
			const message = messages[selected];
			if (message !== undefined) onPaste(message.text);
			return;
		}
		if (data === "c" || data === "y") {
			copySelected();
			return;
		}
		// Anything else is ignored: no state change, no repaint.
	};

	const renderRow = (index: number, width: number): string => {
		const message = messages[index];
		if (message === undefined) return "";
		const summary = summarizePrompt(message.text);
		const suffix = summary.extraLines > 0 ? ` ⏎+${summary.extraLines}` : "";
		const marker = index === selected ? "› " : "  ";
		const row = `${marker}${index + 1}. ${formatTimestamp(message.timestamp)} ${summary.text}${suffix}`;
		const truncated = truncateToWidth(row, width);
		if (index !== selected) return truncated;
		return theme?.inverse?.(truncated) ?? truncated;
	};

	const render = (width: number): string[] => {
		if (count === 0) return [EMPTY];

		const title = `${TITLE} · ${count} prompts${status === undefined ? "" : ` · ${status}`}`;
		const titleLine = theme?.bold?.(title) ?? title;
		const windowEnd = Math.min(count, windowStart + visibleRows);
		const rows: string[] = [];
		for (let index = windowStart; index < windowEnd; index += 1) {
			rows.push(renderRow(index, width));
		}
		return [titleLine, HINT, "", ...rows];
	};

	return {
		render,
		handleInput,
		dispose(): void {
			// Nothing is held that needs releasing.
		},
	};
}
