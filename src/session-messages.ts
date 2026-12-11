export interface SessionEntryLike {
	readonly type: string;
	readonly timestamp?: string;
	readonly message?: {
		readonly role?: string;
		readonly content?: unknown;
		readonly attribution?: string;
	};
	readonly customType?: string;
	readonly attribution?: string;
	readonly details?: unknown;
}

export interface MyMessage {
	readonly kind: "user" | "skill";
	readonly text: string;
	readonly timestamp?: string;
}

export const RESET_BOUNDARY_ENTRY = "reset_boundary";
export const SKILL_PROMPT_CUSTOM_TYPE = "skill-prompt";

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null;
}

export function messageText(content: unknown): string {
	if (typeof content === "string") return content.trim();
	if (!Array.isArray(content)) return "";

	const textParts: string[] = [];
	let imageCount = 0;
	for (const block of content) {
		if (!isRecord(block)) continue;
		if (block["type"] === "text") {
			const text = block["text"];
			if (typeof text === "string" && text.trim().length > 0) textParts.push(text);
		} else if (block["type"] === "image") {
			imageCount += 1;
		}
	}

	const body = textParts.join("\n").trim();
	if (imageCount === 0) return body;
	const label = imageCount === 1 ? "[1 image]" : `[${imageCount} images]`;
	return body.length === 0 ? label : `${body}\n${label}`;
}

export function skillPromptText(details: unknown): string {
	if (!isRecord(details)) return "";
	const name = details["name"];
	if (typeof name !== "string") return "";
	const trimmedName = name.trim();
	if (trimmedName.length === 0) return "";
	const args = details["args"];
	const prompt = typeof args === "string" ? `/skill:${trimmedName} ${args}` : `/skill:${trimmedName}`;
	return prompt.trim();
}

export function collectMyMessages(entries: readonly SessionEntryLike[]): MyMessage[] {
	const messages: MyMessage[] = [];
	for (const entry of entries) {
		if (entry.type === RESET_BOUNDARY_ENTRY) {
			messages.length = 0;
			continue;
		}

		if (entry.type === "message" && entry.message?.role === "user") {
			const attribution = entry.message.attribution;
			if (attribution !== undefined && attribution !== "user") continue;
			const text = messageText(entry.message.content);
			if (text.length === 0) continue;
			if (entry.timestamp === undefined) {
				messages.push({ kind: "user", text });
			} else {
				messages.push({ kind: "user", text, timestamp: entry.timestamp });
			}
			continue;
		}

		if (
			entry.type === "custom_message" &&
			entry.customType === SKILL_PROMPT_CUSTOM_TYPE &&
			entry.attribution === "user"
		) {
			const text = skillPromptText(entry.details);
			if (text.length === 0) continue;
			if (entry.timestamp === undefined) {
				messages.push({ kind: "skill", text });
			} else {
				messages.push({ kind: "skill", text, timestamp: entry.timestamp });
			}
		}
	}
	return messages;
}
