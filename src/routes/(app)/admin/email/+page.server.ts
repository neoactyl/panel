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
	getMailConfig,
	getSmtpConfig,
	listEmailTemplates,
	resetEmailTemplate,
	resetEmailTransport,
	saveEmailTemplate,
	sendTestEmail,
	verifyMailConnection,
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
	const mail = getMailConfig();

	return {
		branding: getBranding(),
		provider: mail.provider,
		configured: mail.configured,
		resendApiKeySet: Boolean(getSetting('resend.apiKey')),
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
  provider: "smtp" | "resend";
  enabled: boolean;
  host: string;
  port: number;
  secure: boolean;
  requireTls: boolean;
  ignoreTls: boolean;
  user: string;
  password: string;
  effectivePassword: string;
  resendApiKey: string;
  effectiveResendApiKey: string;
  clearResendApiKey: boolean;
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
  const provider =
    formString(data, "email.provider") === "resend" ? "resend" : "smtp";
  const clearResendApiKey = Boolean(data.get("clearResendApiKey"));
  const resendApiKey = clearResendApiKey
    ? ""
    : String(data.get("resend.apiKey") ?? "").trim();
  const effectiveResendApiKey = clearResendApiKey
    ? ""
    : resendApiKey || getSetting("resend.apiKey");
  // Resend sends over HTTPS from a verified domain: the sender must be the
  // explicit From address. SMTP may fall back to an email-shaped username.
  const effectiveSender = fromEmail || (provider === "smtp" ? user : "");
  const clearPassword = Boolean(data.get("clearSmtpPassword"));
  const password = clearPassword
    ? ""
    : String(data.get("smtp.password") ?? "");
  const effectivePassword = clearPassword
    ? ""
    : password || getSetting("smtp.password");

  if (provider === "smtp") {
    if (enabled && !host) {
      return { error: "Enter the SMTP server hostname before enabling email." };
    }
    if (port === null || port > 65_535) {
      return { error: "The SMTP port must be a whole number between 1 and 65535." };
    }
    if (mode === "verify" && !host) {
      return { error: "Enter the SMTP server hostname first." };
    }
  } else if (
    (enabled || mode === "verify") &&
    !effectiveResendApiKey
  ) {
    return { error: "Enter a Resend API key before enabling email." };
  }
  if (
    (enabled || mode === "verify") &&
    (!effectiveSender || !emailPattern.test(effectiveSender))
  ) {
    return {
      error:
        provider === "resend"
          ? "Enter a valid sender email address, on a domain verified in Resend (or onboarding@resend.dev for testing to your own address)."
          : "Enter a valid sender email address, or an SMTP username that is an email address.",
    };
  }
  if (
    requireVerification &&
    !(
      enabled &&
      effectiveSender &&
      (provider === "resend" ? effectiveResendApiKey : host)
    )
  ) {
    return {
      error:
        "Configure and enable email delivery before requiring email verification, otherwise new users cannot sign in.",
    };
  }

  const replyTo = formString(data, "smtp.replyTo");
  if (replyTo && !emailPattern.test(replyTo)) {
    return { error: "Enter a valid reply-to address." };
  }

  const isLoopbackHost = ["localhost", "127.0.0.1", "::1"].includes(
    host.toLowerCase(),
  );
  if (
    provider === "smtp" &&
    ignoreTls &&
    !secure &&
    effectivePassword &&
    !isLoopbackHost
  ) {
    return {
      error:
        "Refusing to save plaintext SMTP: a password is configured but TLS is ignored. Enable STARTTLS or implicit TLS, or clear the password for unauthenticated relays.",
    };
  }

  return {
    values: {
      provider,
      enabled,
      host,
      port: port ?? 587,
      secure,
      requireTls,
      ignoreTls,
      user,
      password,
      effectivePassword,
      resendApiKey,
      effectiveResendApiKey,
      clearResendApiKey,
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

    // Shared sender/enable settings always save. Provider-specific
    // connection settings only save for the selected provider, so switching
    // providers never wipes the other provider's stored configuration.
    const values: Partial<Record<SettingKey, string>> = {
      "email.provider": form.provider,
      "smtp.enabled": form.enabled ? "true" : "false",
      "smtp.fromEmail": form.fromEmail,
      "smtp.fromName": form.fromName,
      "smtp.replyTo": form.replyTo,
      "auth.requireEmailVerification": form.requireVerification
        ? "true"
        : "false",
    };

    if (form.provider === "smtp") {
      values["smtp.host"] = form.host;
      values["smtp.port"] = String(form.port);
      values["smtp.secure"] = form.secure ? "true" : "false";
      values["smtp.requireTls"] = form.requireTls ? "true" : "false";
      values["smtp.ignoreTls"] = form.ignoreTls ? "true" : "false";
      values["smtp.user"] = form.user;

      if (form.clearPassword) {
        values["smtp.password"] = "";
      } else if (form.password) {
        values["smtp.password"] = form.password;
      }
    } else {
      if (form.clearResendApiKey) {
        values["resend.apiKey"] = "";
      } else if (form.resendApiKey) {
        values["resend.apiKey"] = form.resendApiKey;
      }
    }

		await updateSettings(values);
		await loadSettings(true);
		resetEmailTransport();

    logActivity({
      userId: locals.user?.id,
      action: "admin.email.smtp",
      message: "Updated email settings",
      metadata: {
        enabled: form.enabled,
        provider: form.provider,
        ...(form.provider === "smtp"
          ? { host: form.host, port: form.port }
          : {}),
      },
    });

		return { success: 'Email settings saved.' };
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

    // Submitted from inside the email form (the Test connection button lives
    // there now): verify the values as typed, saved or not. A bare POST with
    // no form fields falls back to the saved settings.
    if (data.has("smtp.host") || data.has("smtp.fromEmail") || data.has("email.provider")) {
      const parsed = parseSmtpForm(data, "verify");
      if ("error" in parsed) return fail(400, { error: parsed.error });
      const form = parsed.values;

      const result =
        form.provider === "resend"
          ? await verifyMailConnection({
              provider: "resend",
              resendApiKey: form.effectiveResendApiKey,
            })
          : await verifyMailConnection({
              provider: "smtp",
              smtp: {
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
              },
            });

      if (!result.sent) {
        return fail(400, {
          error: result.reason ?? "The email connection could not be verified.",
        });
      }

      return {
        success:
          "Email connection verified successfully (unsaved values). Save these settings to use them for outgoing mail.",
      };
    }

		const result = await verifyMailConnection();

		if (!result.sent) {
			return fail(400, {
				error: result.reason ?? 'The email connection could not be verified.',
			});
		}

		return { success: 'Email connection verified successfully.' };
	},
};
