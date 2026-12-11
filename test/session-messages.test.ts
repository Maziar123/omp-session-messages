import { describe, expect, test } from "bun:test";
import {
	RESET_BOUNDARY_ENTRY,
	SKILL_PROMPT_CUSTOM_TYPE,
	collectMyMessages,
	messageText,
	skillPromptText,
	type SessionEntryLike,
} from "../src/session-messages";

interface UserEntryOptions {
	readonly timestamp?: string;
	readonly attribution?: string;
}

function userEntry(content: unknown, options: UserEntryOptions = {}): SessionEntryLike {
	const message: { role: "user"; content: unknown; attribution?: string } = { role: "user", content };
	if (options.attribution !== undefined) message.attribution = options.attribution;
	if (options.timestamp === undefined) return { type: "message", message };
	return { type: "message", timestamp: options.timestamp, message };
}

function skillEntry(details: unknown, attribution?: string): SessionEntryLike {
	const entry: { type: "custom_message"; customType: string; details: unknown; attribution?: string } = {
		type: "custom_message",
		customType: SKILL_PROMPT_CUSTOM_TYPE,
		details,
	};
	if (attribution !== undefined) entry.attribution = attribution;
	return entry;
}

describe("messageText", () => {
	test("trims a plain string", () => {
		expect(messageText("  hello world \n")).toBe("hello world");
	});

	test("joins text blocks and appends a plural image count line", () => {
		expect(
			messageText([
				{ type: "text", text: "first line" },
				{ type: "text", text: "" },
				{ type: "text", text: "second line" },
				{ type: "image" },
				{ type: "image" },
			]),
		).toBe("first line\nsecond line\n[2 images]");
	});

	test("labels a single image in the singular", () => {
		expect(messageText([{ type: "text", text: "look" }, { type: "image" }])).toBe("look\n[1 image]");
	});

	test("renders an image-only block list as just the image count line", () => {
		expect(messageText([{ type: "image" }])).toBe("[1 image]");
	});

	test("returns an empty string for anything that is not a string or block array", () => {
		expect(messageText(null)).toBe("");
		expect(messageText(42)).toBe("");
		expect(messageText([])).toBe("");
		expect(messageText([{ type: "tool_use" }])).toBe("");
	});
});

describe("skillPromptText", () => {
	test("renders a name and args as a slash command", () => {
		expect(skillPromptText({ name: "review", args: "src/app.ts" })).toBe("/skill:review src/app.ts");
	});

	test("renders a name without args", () => {
		expect(skillPromptText({ name: "review" })).toBe("/skill:review");
	});

	test("returns an empty string for a missing or blank name", () => {
		expect(skillPromptText({})).toBe("");
		expect(skillPromptText({ name: "   " })).toBe("");
		expect(skillPromptText("review")).toBe("");
	});
});

describe("collectMyMessages", () => {
	test("keeps prompts in chronological order with their timestamps", () => {
		const messages = collectMyMessages([
			userEntry("first", { timestamp: "2026-12-11T10:00:00.000Z" }),
			userEntry("second", { timestamp: "2026-12-11T10:01:00.000Z" }),
		]);
		expect(messages).toEqual([
			{ kind: "user", text: "first", timestamp: "2026-12-11T10:00:00.000Z" },
			{ kind: "user", text: "second", timestamp: "2026-12-11T10:01:00.000Z" },
		]);
	});

	test("keeps user-attributed and unattributed prompts but drops agent-attributed ones", () => {
		const messages = collectMyMessages([
			userEntry("unattributed"),
			userEntry("own prompt", { attribution: "user" }),
			userEntry("agent prompt", { attribution: "agent" }),
		]);
		expect(messages).toEqual([
			{ kind: "user", text: "unattributed" },
			{ kind: "user", text: "own prompt" },
		]);
	});

	test("drops assistant messages, tool results and bookkeeping entries", () => {
		const messages = collectMyMessages([
			{ type: "message", message: { role: "assistant", content: "reply" } },
			{ type: "message", message: { role: "tool", content: "tool output" } },
			{ type: "tool_result", message: { role: "user", content: "not a prompt" } },
			{ type: "bookkeeping" },
		]);
		expect(messages).toEqual([]);
	});

	test("renders a user-attributed skill prompt as a slash command", () => {
		const messages = collectMyMessages([skillEntry({ name: "review", args: "src/app.ts" }, "user")]);
		expect(messages).toEqual([{ kind: "skill", text: "/skill:review src/app.ts" }]);
	});

	test("renders a skill prompt without args", () => {
		const messages = collectMyMessages([skillEntry({ name: "review" }, "user")]);
		expect(messages).toEqual([{ kind: "skill", text: "/skill:review" }]);
	});

	test("drops an agent-attributed skill prompt", () => {
		expect(collectMyMessages([skillEntry({ name: "review", args: "src/app.ts" }, "agent")])).toEqual([]);
		expect(collectMyMessages([skillEntry({ name: "review", args: "src/app.ts" })])).toEqual([]);
	});

	test("ignores custom messages that are not skill prompts", () => {
		const messages = collectMyMessages([
			{ type: "custom_message", customType: "note", details: { name: "review" }, attribution: "user" },
		]);
		expect(messages).toEqual([]);
	});

	test("a reset boundary hides every earlier prompt", () => {
		const messages = collectMyMessages([
			userEntry("before reset"),
			skillEntry({ name: "review", args: "src/app.ts" }, "user"),
			{ type: RESET_BOUNDARY_ENTRY },
			userEntry("after reset"),
		]);
		expect(messages).toEqual([{ kind: "user", text: "after reset" }]);
	});

	test("skips prompts whose rendered text is empty", () => {
		const messages = collectMyMessages([userEntry(""), userEntry("   "), userEntry([]), userEntry("kept")]);
		expect(messages).toEqual([{ kind: "user", text: "kept" }]);
	});

	test("renders block content with images inside a collected prompt", () => {
		const messages = collectMyMessages([userEntry([{ type: "text", text: "look" }, { type: "image" }])]);
		expect(messages).toEqual([{ kind: "user", text: "look\n[1 image]" }]);
	});
});
