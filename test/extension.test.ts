import { describe, expect, test } from "bun:test";
import sessionMessagesExtension, { COMMAND_NAME, SHORTCUT } from "../src/extension.ts";
import type { OverlayView } from "../src/overlay.ts";

const DESCRIPTION = "List this chat's own prompts; copy or paste one";

interface Notification {
	readonly message: string;
	readonly type?: string;
}

interface Session {
	readonly view: OverlayView;
	readonly doneCalls: number;
}

interface Registered {
	readonly description: string | undefined;
}

interface Harness {
	readonly commandDescription: string | undefined;
	readonly shortcutDescription: string | undefined;
	readonly registerCommandHandler: (args: string) => Promise<void>;
	readonly registerShortcutHandler: () => Promise<void>;
	readonly notifications: Notification[];
	readonly pasted: string[];
	readonly customOptions: unknown[];
	readonly sessions: Session[];
}

function createHarness(entries: readonly unknown[], hasUI = true): Harness {
	const commands: Record<string, Registered & { handler: (args: string, ctx: never) => Promise<void> | void }> = {};
	const shortcuts: Record<string, Registered & { handler: (ctx: never) => Promise<void> | void }> = {};

	const pi = {
		registerCommand(name: string, options: Registered & { handler: (args: string, ctx: never) => Promise<void> | void }): void {
			commands[name] = options;
		},
		registerShortcut(name: string, options: Registered & { handler: (ctx: never) => Promise<void> | void }): void {
			shortcuts[name] = options;
		},
	};
	sessionMessagesExtension(pi as never);

	const notifications: Notification[] = [];
	const pasted: string[] = [];
	const customOptions: unknown[] = [];
	const sessions: Session[] = [];

	const ctx = {
		hasUI,
		ui: {
			notify(message: string, type?: string): void {
				notifications.push({ message, type });
			},
			pasteToEditor(text: string): void {
				pasted.push(text);
			},
			custom(factory: unknown, options?: unknown): OverlayView {
				customOptions.push(options);
				let doneCalls = 0;
				const view = (
					factory as (
						ui: { requestRender(): void },
						theme: unknown,
						keybindings: unknown,
						done: () => void,
					) => OverlayView
				)(
					{ requestRender(): void {} },
					{},
					{},
					() => {
						doneCalls += 1;
					},
				);
				sessions.push({ view, get doneCalls(): number { return doneCalls; } });
				return view;
			},
		},
		sessionManager: {
			getBranch(): readonly unknown[] {
				return entries;
			},
		},
	};

	const command = commands[COMMAND_NAME];
	const shortcut = shortcuts[SHORTCUT];
	if (command === undefined || shortcut === undefined) throw new Error("extension did not register");

	return {
		commandDescription: command.description,
		shortcutDescription: shortcut.description,
		registerCommandHandler: (args) => Promise.resolve(command.handler(args, ctx as never)),
		registerShortcutHandler: () => Promise.resolve(shortcut.handler(ctx as never)),
		notifications,
		pasted,
		customOptions,
		sessions,
	};
}

const OLDER = {
	type: "message",
	timestamp: "2026-12-11T10:00:00",
	message: { role: "user", content: "older prompt", attribution: "user" },
};

const NEWEST = {
	type: "message",
	timestamp: "2026-12-11T10:00:01",
	message: { role: "user", content: "newest prompt\nwith a second line", attribution: "user" },
};

describe("sessionMessagesExtension", () => {
	test("registers the command and shortcut with the shared description", () => {
		const harness = createHarness([]);
		expect(harness.commandDescription).toBe(DESCRIPTION);
		expect(harness.shortcutDescription).toBe(DESCRIPTION);
		expect(COMMAND_NAME).toBe("session-messages");
		expect(SHORTCUT).toBe("alt+shift+m");
	});

	test("notifies and never opens the overlay when the branch has no prompts", async () => {
		const harness = createHarness([]);
		await harness.registerCommandHandler("");
		expect(harness.notifications).toEqual([{ message: "No prompts in this chat yet.", type: "info" }]);
		expect(harness.customOptions).toEqual([]);
		expect(harness.sessions).toEqual([]);
	});

	test("opens the overlay with { overlay: true } when prompts exist", async () => {
		const harness = createHarness([OLDER, NEWEST]);
		await harness.registerCommandHandler("");
		expect(harness.customOptions).toEqual([{ overlay: true }]);
		expect(harness.sessions.length).toBe(1);
		expect(harness.notifications).toEqual([]);
	});

	test("Enter pastes the newest prompt and closes the overlay", async () => {
		const harness = createHarness([OLDER, NEWEST]);
		await harness.registerCommandHandler("ignored arguments");
		const session = harness.sessions[0];
		if (session === undefined) throw new Error("overlay did not open");

		session.view.handleInput("\r");
		expect(harness.pasted).toEqual(["newest prompt\nwith a second line"]);
		expect(session.doneCalls).toBe(1);
	});

	test("warns and does not open when the host has no UI", async () => {
		const harness = createHarness([OLDER, NEWEST], false);
		await harness.registerCommandHandler("");
		expect(harness.notifications).toEqual([
			{ message: "session-messages needs the interactive TUI.", type: "warning" },
		]);
		expect(harness.customOptions).toEqual([]);
		expect(harness.sessions).toEqual([]);
	});

	test("the shortcut opens the same overlay and closes it", async () => {
		const harness = createHarness([OLDER]);
		await harness.registerShortcutHandler();
		expect(harness.customOptions).toEqual([{ overlay: true }]);

		const session = harness.sessions[0];
		if (session === undefined) throw new Error("overlay did not open");
		session.view.handleInput("q");
		expect(session.doneCalls).toBe(1);
	});
});
