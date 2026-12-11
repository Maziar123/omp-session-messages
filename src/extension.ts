import type { ExtensionAPI, ExtensionContext } from "@oh-my-pi/pi-coding-agent";
import { copyTextToClipboard } from "./clipboard.ts";
import { createMessagesOverlay } from "./overlay.ts";
import { collectMyMessages } from "./session-messages.ts";

export const COMMAND_NAME = "session-messages";
export const SHORTCUT = "alt+shift+m";

const DESCRIPTION = "List this chat's own prompts; copy or paste one";
const NO_UI_MESSAGE = "session-messages needs the interactive TUI.";
const NO_PROMPTS_MESSAGE = "No prompts in this chat yet.";

async function openOverlay(ctx: ExtensionContext): Promise<void> {
	if (!ctx.hasUI) {
		ctx.ui.notify(NO_UI_MESSAGE, "warning");
		return;
	}

	const messages = collectMyMessages(ctx.sessionManager.getBranch());
	if (messages.length === 0) {
		ctx.ui.notify(NO_PROMPTS_MESSAGE, "info");
		return;
	}

	await ctx.ui.custom(
		(ui, theme, _keybindings, done) =>
			createMessagesOverlay({
				messages,
				host: { requestRender: () => ui.requestRender() },
				theme,
				onPaste: (text) => {
					done(undefined);
					ctx.ui.pasteToEditor(text);
				},
				onCopy: (text) => copyTextToClipboard(text),
				onClose: () => done(undefined),
			}),
		{ overlay: true },
	);
}

export default function sessionMessagesExtension(pi: ExtensionAPI): void {
	pi.registerCommand(COMMAND_NAME, {
		description: DESCRIPTION,
		handler: (_args, ctx) => openOverlay(ctx),
	});
	pi.registerShortcut(SHORTCUT, {
		description: DESCRIPTION,
		handler: (ctx) => openOverlay(ctx),
	});
}
