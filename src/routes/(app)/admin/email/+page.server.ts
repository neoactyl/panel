import { fail } from '@sveltejs/kit';
import { requireAdmin } from '#lib/server/auth/admin.ts';
import {
	getBool,
	getBranding,
	getSetting,
	loadSettings,
	updateSettings,
	type SettingKey,
} from '#lib/server/config/settings.ts';
import { EMAIL_EVENTS, findEmailEvent } from '#lib/server/email/events.ts';
import {
	emailEventSettings,
	getSmtpConfig,
	listEmailTemplates,
	resetEmailTemplate,
	resetEmailTransport,
	saveEmailTemplate,
	sendTestEmail,
	verifySmtpConnection,
} from '#lib/server/email/mailer.ts';
import { getEmailTemplateFilePath } from '#lib/server/email/template-store.ts';
import { findEmailTemplate } from '#lib/server/email/templates.ts';
import { formBoolean, formInt, formString } from '#lib/server/forms.ts';
import { logActivity } from '#lib/server/system/logs.ts';
import type { Actions, PageServerLoad } from './$types';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const load: PageServerLoad = async ({ locals }) => {
	requireAdmin(locals);

	const config = getSmtpConfig();

	return {
		branding: getBranding(),
		smtp: {
			enabled: config.enabled,
			host: config.host,
			port: config.port,
			secure: config.secure,
			requireTls: config.requireTls,
			ignoreTls: config.ignoreTls,
			user: config.user,
			fromEmail: config.fromEmail,
			fromName: config.fromName,
			replyTo: config.replyTo,
			passwordSet: Boolean(getSetting('smtp.password')),
			configured: config.configured,
		},
		requireEmailVerification: getBool('auth.requireEmailVerification'),
		events: emailEventSettings(),
		templateFile: getEmailTemplateFilePath(),
		templates: await listEmailTemplates(),
	};
};

type ParsedSmtpForm = {
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  requireTls: boolean;
  ignoreTls: boolean;
  user: string;
  password: string;
  effectivePassword: string;
  fromEmail: string;
  effectiveSender: string;
  fromName: string;
  replyTo: string;
  requireVerification: boolean;
  clearPassword: boolean;
};

/**
 * Parse and validate the SMTP form. Shared by saveSmtp (persist) and verify
 * (test unsaved values) so both apply exactly the same rules — previously
 * Test connection only looked at the saved settings, so it reported
 * "SMTP is disabled" for a correctly filled-in but unsaved form.
 */
const parseSmtpForm = (
  data: FormData,
  mode: "save" | "verify",
): { values: ParsedSmtpForm } | { error: string } => {
  const enabled = formBoolean(data, "smtp.enabled");
  const host = formString(data, "smtp.host");
  const port = formInt(data, "smtp.port", 1);
  const fromEmail = formString(data, "smtp.fromEmail");
  const user = formString(data, "smtp.user");
  const requireVerification = formBoolean(
    data,
    "auth.requireEmailVerification",
  );
  const ignoreTls = formBoolean(data, "smtp.ignoreTls");
  // STARTTLS is meaningless when we deliberately send in plaintext.
  const requireTls = formBoolean(data, "smtp.requireTls") && !ignoreTls;
  const secure = formBoolean(data, "smtp.secure");
  const effectiveSender = fromEmail || user;
  const clearPassword = Boolean(data.get("clearSmtpPassword"));
  const password = clearPassword
    ? ""
    : String(data.get("smtp.password") ?? "");
  const effectivePassword = clearPassword
    ? ""
    : password || getSetting("smtp.password");

  if (enabled && !host) {
    return { error: "Enter the SMTP server hostname before enabling email." };
  }
  if (port === null || port > 65_535) {
    return { error: "The SMTP port must be a whole number between 1 and 65535." };
  }
  if (mode === "verify" && !host) {
    return { error: "Enter the SMTP server hostname first." };
  }
  if (
    (enabled || mode === "verify") &&
    (!effectiveSender || !emailPattern.test(effectiveSender))
  ) {
    return {
      error:
        "Enter a valid sender email address, or an SMTP username that is an email address.",
    };
  }
  if (requireVerification && !(enabled && host && effectiveSender)) {
    return {
      error:
        "Configure and enable SMTP before requiring email verification, otherwise new users cannot sign in.",
    };
  }

  const replyTo = formString(data, "smtp.replyTo");
  if (replyTo && !emailPattern.test(replyTo)) {
    return { error: "Enter a valid reply-to address." };
  }

  const isLoopbackHost = ["localhost", "127.0.0.1", "::1"].includes(
    host.toLowerCase(),
  );
  if (ignoreTls && !secure && effectivePassword && !isLoopbackHost) {
    return {
      error:
        "Refusing to save plaintext SMTP: a password is configured but TLS is ignored. Enable STARTTLS or implicit TLS, or clear the password for unauthenticated relays.",
    };
  }

  return {
    values: {
      enabled,
      host,
      port,
      secure,
      requireTls,
      ignoreTls,
      user,
      password,
      effectivePassword,
      fromEmail,
      effectiveSender,
      fromName: formString(data, "smtp.fromName"),
      replyTo,
      requireVerification,
      clearPassword,
    },
  };
};

export const actions: Actions = {
  saveSmtp: async ({ locals, request }) => {
    requireAdmin(locals);
    const data = await request.formData();
    const parsed = parseSmtpForm(data, "save");
    if ("error" in parsed) return fail(400, { error: parsed.error });
    const form = parsed.values;

    const values: Partial<Record<SettingKey, string>> = {
      "smtp.enabled": form.enabled ? "true" : "false",
      "smtp.host": form.host,
      "smtp.port": String(form.port),
      "smtp.secure": form.secure ? "true" : "false",
      "smtp.requireTls": form.requireTls ? "true" : "false",
      "smtp.ignoreTls": form.ignoreTls ? "true" : "false",
      "smtp.user": form.user,
      "smtp.fromEmail": form.fromEmail,
      "smtp.fromName": form.fromName,
      "smtp.replyTo": form.replyTo,
      "auth.requireEmailVerification": form.requireVerification
        ? "true"
        : "false",
    };

    if (form.clearPassword) {
      values["smtp.password"] = "";
    } else if (form.password) {
      values["smtp.password"] = form.password;
    }

		await updateSettings(values);
		await loadSettings(true);
		resetEmailTransport();

    logActivity({
      userId: locals.user?.id,
      action: "admin.email.smtp",
      message: "Updated SMTP settings",
      metadata: { enabled: form.enabled, host: form.host, port: form.port },
    });

		return { success: 'SMTP settings saved.' };
	},

	saveEvents: async ({ locals, request }) => {
		requireAdmin(locals);
		const data = await request.formData();

		const values: Partial<Record<SettingKey, string>> = {};

		for (const event of EMAIL_EVENTS) {
			values[event.key] = formBoolean(data, event.key) ? 'true' : 'false';
		}

		await updateSettings(values);
		await loadSettings(true);

		logActivity({
			userId: locals.user?.id,
			action: 'admin.email.events',
			message: 'Updated email notification events',
			metadata: { events: Object.keys(values) },
		});

		return { success: 'Email events saved.' };
	},

	saveTemplate: async ({ locals, request }) => {
		requireAdmin(locals);
		const data = await request.formData();

		const key = formString(data, 'key');
		if (!findEmailTemplate(key)) {
			return fail(400, { error: 'Choose a valid email template.' });
		}

		const subject = formString(data, 'subject');
		const body = String(data.get('body') ?? '').trim();

		if (!body) {
			return fail(400, { error: 'The template body cannot be empty.' });
		}
		if (key !== 'layout' && !subject) {
			return fail(400, { error: 'The subject line cannot be empty.' });
		}

		try {
			await saveEmailTemplate(key, subject, body);
		} catch (cause) {
			return fail(400, {
				error:
					cause instanceof Error
						? cause.message
						: 'The template file could not be written. Check that the data directory is writable.',
			});
		}

		logActivity({
			userId: locals.user?.id,
			action: 'admin.email.template',
			message: `Updated email template "${key}"`,
		});

		return { success: 'Email template saved.' };
	},

	resetTemplate: async ({ locals, request }) => {
		requireAdmin(locals);
		const data = await request.formData();
		const key = formString(data, 'key');

		if (!findEmailTemplate(key)) {
			return fail(400, { error: 'Choose a valid email template.' });
		}

		try {
			await resetEmailTemplate(key);
		} catch (cause) {
			return fail(400, {
				error:
					cause instanceof Error
						? cause.message
						: 'The template file could not be written. Check that the data directory is writable.',
			});
		}

		logActivity({
			userId: locals.user?.id,
			action: 'admin.email.template.reset',
			message: `Reset email template "${key}"`,
		});

		return { success: 'Template restored to its default.' };
	},

	test: async ({ locals, request }) => {
		requireAdmin(locals);
		const data = await request.formData();
		const to = formString(data, 'to');
		const templateKey = formString(data, 'templateKey');

		if (!emailPattern.test(to)) {
			return fail(400, { error: 'Enter a valid recipient email address.' });
		}
		if (templateKey && !findEmailTemplate(templateKey)) {
			return fail(400, { error: 'Choose a valid email template.' });
		}

		const result = await sendTestEmail(to, templateKey || undefined);

		if (!result.sent) {
			return fail(400, {
				error: result.reason ?? 'The test email could not be sent.',
			});
		}

		logActivity({
			userId: locals.user?.id,
			action: 'admin.email.test',
			message: `Sent a test email to ${to}`,
			metadata: { template: templateKey || 'default' },
		});

		return { success: `Test email sent to ${to}.` };
	},

  verify: async ({ locals, request }) => {
    requireAdmin(locals);
    const data = await request.formData().catch(() => new FormData());

    // Submitted from inside the SMTP form (the Test connection button lives
    // there now): verify the values as typed, saved or not. A bare POST with
    // no form fields falls back to the saved settings.
    if (data.has("smtp.host") || data.has("smtp.fromEmail")) {
      const parsed = parseSmtpForm(data, "verify");
      if ("error" in parsed) return fail(400, { error: parsed.error });
      const form = parsed.values;

      const result = await verifySmtpConnection({
        enabled: true,
        host: form.host,
        port: form.port,
        secure: form.secure,
        requireTls: form.requireTls,
        ignoreTls: form.ignoreTls,
        user: form.user,
        password: form.effectivePassword,
        fromEmail: form.effectiveSender,
        fromName: form.fromName || getBranding().name,
        replyTo: form.replyTo,
        configured: true,
      });

      if (!result.sent) {
        return fail(400, {
          error: result.reason ?? "The SMTP connection could not be verified.",
        });
      }

      return {
        success:
          "SMTP connection verified successfully (unsaved values). Save these settings to use them for outgoing mail.",
      };
    }

		const result = await verifySmtpConnection();

		if (!result.sent) {
			return fail(400, {
				error: result.reason ?? 'The SMTP connection could not be verified.',
			});
		}

		return { success: 'SMTP connection verified successfully.' };
	},
};
