import { createHash } from 'node:crypto';
import { createTransport, type Transporter } from 'nodemailer';
import { Resend } from 'resend';
import { getBool, getBranding, getNumber, getSetting, type SettingKey } from '#lib/server/config/settings.ts';
import { readEmailTemplateFile, updateEmailTemplateFile } from '#lib/server/email/template-store.ts';
import {
	DEFAULT_EMAIL_LAYOUT_KEY,
	DEFAULT_EMAIL_TEMPLATES,
	findEmailTemplate,
	getEmailBaseVariables,
	renderEmail,
	renderTemplateString,
	type EmailTemplateDefinition,
} from '#lib/server/email/templates.ts';
import { EMAIL_EVENTS, findEmailEvent, type EmailEventKey } from '#lib/server/email/events.ts';

export type SmtpConfig = {
	enabled: boolean;
	host: string;
	port: number;
	secure: boolean;
	requireTls: boolean;
	/** Never upgrade to STARTTLS; send in plaintext even if the server offers it. */
	ignoreTls: boolean;
	user: string;
	password: string;
	fromEmail: string;
	fromName: string;
	replyTo: string;
	configured: boolean;
};

export class EmailTemplateError extends Error {
	code: 'NOT_FOUND' | 'VALIDATION';

	constructor(message: string, code: EmailTemplateError['code'], cause?: unknown) {
		super(message, { cause });
		this.name = 'EmailTemplateError';
		this.code = code;
	}
}

export type EmailSendResult = {
	sent: boolean;
	reason?: string;
	messageId?: string;
};

export type EmailTemplateView = EmailTemplateDefinition & {
	customized: boolean;
	sampleVariables: Record<string, string>;
};

const SMTP_TIMEOUT_MS = 20_000;

export const getSmtpConfig = (): SmtpConfig => {
	const enabled = getBool('smtp.enabled');
	const host = getSetting('smtp.host').trim();
	const rawPort = Math.floor(getNumber('smtp.port'));
	const port = rawPort >= 1 && rawPort <= 65_535 ? rawPort : 587;
	const user = getSetting('smtp.user').trim();
	const fromEmail = getSetting('smtp.fromEmail').trim() || user;
	const fromName = getSetting('smtp.fromName').trim() || getBranding().name;

	return {
		enabled,
		host,
		port,
		secure: getBool('smtp.secure'),
		requireTls: getBool('smtp.requireTls'),
		ignoreTls: getBool('smtp.ignoreTls'),
		user,
		password: getSetting('smtp.password'),
		fromEmail,
		fromName,
		replyTo: getSetting('smtp.replyTo').trim(),
		configured: enabled && Boolean(host) && Boolean(fromEmail),
	};
};

export type EmailProvider = 'smtp' | 'resend';

export const resolveEmailProvider = (value: string): EmailProvider =>
	value.trim().toLowerCase() === 'resend' ? 'resend' : 'smtp';

export type MailConfig = {
	provider: EmailProvider;
	/** Master toggle shared by both providers (`smtp.enabled` setting). */
	enabled: boolean;
	smtp: SmtpConfig;
	resendApiKey: string;
	/** Sender address (shared `smtp.fromEmail`/`smtp.fromName`/`smtp.replyTo` settings). */
	fromEmail: string;
	fromName: string;
	replyTo: string;
	configured: boolean;
};

export const getMailConfig = (): MailConfig => {
	const smtp = getSmtpConfig();
	const provider = resolveEmailProvider(getSetting('email.provider'));
	const resendApiKey = getSetting('resend.apiKey').trim();

	return {
		provider,
		enabled: smtp.enabled,
		smtp,
		resendApiKey,
		fromEmail: smtp.fromEmail,
		fromName: smtp.fromName,
		replyTo: smtp.replyTo,
		configured:
			provider === 'resend'
				? smtp.enabled && Boolean(resendApiKey) && Boolean(smtp.fromEmail)
				: smtp.configured
	};
};

export const isEmailReady = () => getMailConfig().configured;

let cachedTransport: { key: string; transporter: Transporter } | undefined;

const closeTransport = (cached?: { transporter: Transporter }) => {
	try {
		cached?.transporter.close();
	} catch {}
};

const MAX_CONCURRENT_SENDS = 5;
let activeSends = 0;
const sendWaiters: Array<() => void> = [];

const acquireSendSlot = async () => {
	if (activeSends < MAX_CONCURRENT_SENDS) {
		activeSends++;
		return;
	}
	await new Promise<void>((resolve) => sendWaiters.push(resolve));
	activeSends++;
};

const releaseSendSlot = () => {
	activeSends = Math.max(0, activeSends - 1);
	sendWaiters.shift()?.();
};

const createTransporter = (config: SmtpConfig): Transporter =>
	createTransport({
		host: config.host,
		port: config.port,
		secure: config.secure,
		requireTLS: config.requireTls,
		ignoreTLS: config.ignoreTls,
		auth: config.user ? { user: config.user, pass: config.password } : undefined,
		connectionTimeout: SMTP_TIMEOUT_MS,
		greetingTimeout: SMTP_TIMEOUT_MS,
		socketTimeout: SMTP_TIMEOUT_MS,
	});

const getTransport = () => {
	const config = getSmtpConfig();
	if (!config.configured) return null;

	const key = createHash('sha256')
		.update(
			JSON.stringify([
				config.host,
				config.port,
				config.secure,
				config.requireTls,
				config.ignoreTls,
				config.user,
				config.password,
			]),
		)
		.digest('hex');

	if (cachedTransport?.key !== key) {
		closeTransport(cachedTransport);
		cachedTransport = { key, transporter: createTransporter(config) };
	}

	return cachedTransport.transporter;
};

let cachedResend: { key: string; client: Resend } | undefined;

const getResendClient = (apiKey: string): Resend | null => {
	if (!apiKey) return null;

	const key = createHash('sha256').update(apiKey).digest('hex');
	if (cachedResend?.key !== key) {
		// No baseUrl override: the SDK honours RESEND_BASE_URL from the
		// environment, which is useful for proxies/testing.
		cachedResend = { key, client: new Resend(apiKey) };
	}

	return cachedResend.client;
};

const describeResendError = (error: {
	name?: string;
	message?: string;
	statusCode?: number | null;
}): string => {
	const code = error.name ? `${error.name}` : '';
	const message = (error.message ?? '').replace(/[\r\n]+/g, ' ').trim();
	const detail = [code, message].filter(Boolean).join(': ');
	return detail ? ` (${detail.slice(0, 200)})` : '';
};

export const resetEmailTransport = () => {
	closeTransport(cachedTransport);
	cachedTransport = undefined;
	cachedResend = undefined;
};

const SAMPLE_PANEL_URL = 'https://panel.example.com';

/** Remove CR/LF and control characters so values cannot inject extra headers. */
const sanitizeHeaderValue = (value: string) =>
	value
		.replace(/[\u0000-\u001f\u007f]+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const fromHeader = (config: SmtpConfig) => {
	const email = sanitizeHeaderValue(config.fromEmail);
	const name = sanitizeHeaderValue(config.fromName);

	return name ? `"${name.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}" <${email}>` : email;
};

const htmlToText = (value: string) =>
	value
		.replace(/<[^>]+>/g, ' ')
		.replace(/&nbsp;/gi, ' ')
		.replace(/&amp;/gi, '&')
		.replace(/&lt;/gi, '<')
		.replace(/&gt;/gi, '>')
		.replace(/&quot;/gi, '"')
		.replace(/&#39;/g, "'")
		.replace(/\s+/g, ' ')
		.trim();

type SendRawInput = {
	to: string;
	subject: string;
	html: string;
	text?: string;
};

export const sendRawEmail = async ({ to, subject, html, text }: SendRawInput): Promise<EmailSendResult> => {
	const mail = getMailConfig();
	const config = mail.smtp;

	if (!mail.configured) {
		return {
			sent: false,
			reason: mail.enabled
				? mail.provider === 'resend'
					? 'Resend is enabled, but the API key or sender address is missing.'
					: 'SMTP is enabled, but the host or sender address is missing.'
				: 'Email is disabled.',
		};
	}

	const recipient = sanitizeHeaderValue(to);
	if (!recipient) return { sent: false, reason: 'No recipient address was provided.' };

	if (!/^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(recipient))
		return { sent: false, reason: 'The recipient address is invalid.' };

	const replyTo = config.replyTo ? sanitizeHeaderValue(config.replyTo) : '';
	const validReplyTo = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/.test(replyTo) ? replyTo : undefined;
	const cleanSubject = sanitizeHeaderValue(subject);

	await acquireSendSlot();
	try {
		if (mail.provider === 'resend') {
			const client = getResendClient(mail.resendApiKey);
			if (!client) return { sent: false, reason: 'The Resend API key is missing.' };

			const { data, error } = await client.emails.send({
				from: fromHeader(config),
				to: recipient,
				subject: cleanSubject,
				html,
				text: text ?? htmlToText(html),
				replyTo: validReplyTo
			});

			if (error) {
				console.error(`Resend rejected email to ${to}.`, error);
				return {
					sent: false,
					reason: 'Resend rejected the message' + describeResendError(error) + '.'
				};
			}

			return { sent: true, messageId: data?.id };
		}

		const transport = getTransport();
		if (!transport) return { sent: false, reason: 'SMTP is disabled.' };

		const info = await transport.sendMail({
			from: fromHeader(config),
			to: recipient,
			subject: cleanSubject,
			html,
			text: text ?? htmlToText(html),
			replyTo: validReplyTo,
		});

		return { sent: true, messageId: info.messageId };
	} catch (cause) {
		console.error(`Unable to send email to ${to}.`, cause);
		return {
			sent: false,
			reason:
				(mail.provider === 'resend'
					? 'Resend could not be reached or rejected the message'
					: 'The SMTP server could not be reached or rejected the message') +
				describeSmtpError(cause) +
				'.',
		};
	} finally {
		releaseSendSlot();
	}
};

const sampleVariables = (template: EmailTemplateDefinition) =>
	Object.fromEntries(template.variables.map((variable) => [variable.key, variable.sample]));

export const getEmailTemplate = async (key: string): Promise<EmailTemplateView | null> => {
	const definition = findEmailTemplate(key);
	if (!definition) return null;

	const stored = (await readEmailTemplateFile())[key];

	return {
		...definition,
		subject: stored?.subject ?? definition.subject,
		body: stored?.body ?? definition.body,
		customized: Boolean(stored),
		sampleVariables: sampleVariables(definition),
	};
};

export const listEmailTemplates = async (): Promise<EmailTemplateView[]> => {
	const overrides = await readEmailTemplateFile();

	return DEFAULT_EMAIL_TEMPLATES.map((definition) => {
		const stored = overrides[definition.key];
		return {
			...definition,
			subject: stored?.subject ?? definition.subject,
			body: stored?.body ?? definition.body,
			customized: Boolean(stored),
			sampleVariables: sampleVariables(definition),
		};
	});
};

export const saveEmailTemplate = async (key: string, subject: string, body: string) => {
	const definition = findEmailTemplate(key);
	if (!definition) throw new EmailTemplateError('Unknown email template.', 'NOT_FOUND');

	const cleanBody = body.trim();
	if (!cleanBody) throw new EmailTemplateError('The template body cannot be empty.', 'VALIDATION');
	if (cleanBody.length > 200_000)
		throw new EmailTemplateError('The template body is too large (200 KB max).', 'VALIDATION');

	const cleanSubject = key === DEFAULT_EMAIL_LAYOUT_KEY ? '' : subject.trim();
	if (cleanSubject.length > 500)
		throw new EmailTemplateError('The template subject is too long (500 characters max).', 'VALIDATION');

	await updateEmailTemplateFile((templates) => {
		templates[key] = { subject: cleanSubject, body: cleanBody };
	});
};

export const resetEmailTemplate = async (key: string) => {
	if (!findEmailTemplate(key)) throw new EmailTemplateError('Unknown email template.', 'NOT_FOUND');

	await updateEmailTemplateFile((templates) => {
		delete templates[key];
	});
};

export type SendTemplateInput = {
	to: string;
	variables?: Record<string, unknown>;
};

export const sendTemplateEmail = async (
	templateKey: string,
	{ to, variables = {} }: SendTemplateInput,
): Promise<EmailSendResult> => {
	if (!to.trim()) return { sent: false, reason: 'No recipient address was provided.' };
	if (!isEmailReady()) {
		return { sent: false, reason: 'Email is not configured or is disabled.' };
	}

	const [layout, template] = await Promise.all([
		getEmailTemplate(DEFAULT_EMAIL_LAYOUT_KEY),
		getEmailTemplate(templateKey),
	]);

	if (!layout || !template) {
		return { sent: false, reason: 'The email template could not be found.' };
	}

	const rendered = renderEmail({
		layout: { subject: layout.subject, body: layout.body },
		template: { subject: template.subject, body: template.body },
		variables,
	});

	return sendRawEmail({ to, subject: rendered.subject, html: rendered.html });
};

export const sendEventEmail = async (
	eventKey: EmailEventKey,
	{ to, variables = {} }: SendTemplateInput,
): Promise<EmailSendResult> => {
	const event = findEmailEvent(eventKey);
	if (!event) return { sent: false, reason: 'Unknown email event.' };
	if (!getBool(event.key)) return { sent: false, reason: 'This email is disabled.' };

	return sendTemplateEmail(event.templateKey, { to, variables });
};

export const sendTestEmail = async (to: string, templateKey?: string) => {
	if (templateKey) {
		const template = await getEmailTemplate(templateKey);
		if (!template) return { sent: false, reason: 'The email template could not be found.' };

		const base = getEmailBaseVariables();
		// Use real branding and panel links, substituting the sample panel URL
		// so test buttons point at the actual panel instead of example.com.
		const variables = Object.fromEntries(
			Object.entries(template.sampleVariables).map(([key, value]) => [
				key,
				value.split(SAMPLE_PANEL_URL).join(base.panelUrl || SAMPLE_PANEL_URL),
			]),
		);

		return sendTemplateEmail(templateKey, {
			to,
			variables: { ...variables, ...base, userEmail: to },
		});
	}

	const layout = await getEmailTemplate(DEFAULT_EMAIL_LAYOUT_KEY);
	if (!layout) return { sent: false, reason: 'The email layout could not be found.' };

	const variables = {
		userName: 'there',
		...getEmailBaseVariables(),
	};
	const viaResend = getMailConfig().provider === 'resend';
	const subject = viaResend ? 'Your Resend settings work' : 'Your SMTP settings work';
	const content =
		`<h1 style="margin:0 0 14px;font-size:20px;line-height:1.3;color:#ffffff;">${viaResend ? 'Resend' : 'SMTP'} is working</h1>` +
		'<p style="margin:0 0 14px;">Hi {{userName}},</p>' +
		'<p style="margin:0;">This is a test message sent by the admin email settings page. If you can read it, outgoing mail is configured correctly.</p>';
	const html = renderTemplateString(
		layout.body,
		{
			...variables,
			subject,
			content: renderTemplateString(content, variables),
		},
		{ allowRawContent: true },
	);

	return sendRawEmail({ to, subject, html });
};

const describeSmtpError = (cause: unknown): string => {
	const record = cause && typeof cause === 'object' ? (cause as Record<string, unknown>) : null;
	const code = record
		? String(record.code ?? record.name ?? record.statusCode ?? '')
		: '';
	const rawMessage =
		cause instanceof Error
			? cause.message
			: record && typeof record.message === 'string'
				? record.message
				: '';
	const message = rawMessage.replace(/[\r\n]+/g, ' ').trim();
	const detail = (code ? `${code}: ` : '') + message;
	return detail ? ` (${detail.slice(0, 200)})` : '';
};

export type VerifyMailInput = {
	provider?: EmailProvider | string;
	resendApiKey?: string;
	smtp?: SmtpConfig;
};

/**
 * Verify the configured email provider without sending. Pass values built
 * from the admin form to test unsaved settings; without input, the saved
 * settings are used and an explicit "disabled" reason is returned when
 * email is off. For Resend this lists domains over the HTTPS API, which
 * validates the API key (401/403 surface as the failure reason).
 */
export const verifyMailConnection = async (input?: VerifyMailInput): Promise<EmailSendResult> => {
	const mail = getMailConfig();
	const provider = input?.provider ? resolveEmailProvider(input.provider) : mail.provider;

	if (provider === 'resend') {
		const apiKey = (input?.resendApiKey ?? mail.resendApiKey).trim();
		if (!apiKey) {
			return { sent: false, reason: 'Add a Resend API key first.' };
		}
		if (!input && !mail.enabled) {
			return {
				sent: false,
				reason:
					'Email is disabled. Enter the Resend API key, enable outgoing email, and save — or use Test connection inside the form to check unsaved values.'
			};
		}

		const client = getResendClient(apiKey);
		if (!client) return { sent: false, reason: 'The Resend API key is missing.' };

		try {
			const { error } = await client.domains.list();
			if (error) {
				console.error('Resend verification failed.', error);
				return {
					sent: false,
					reason: 'Resend rejected the API key or request' + describeResendError(error) + '.'
				};
			}
			return { sent: true };
		} catch (cause) {
			console.error('Resend verification failed.', cause);
			return {
				sent: false,
				reason: 'Resend could not be reached' + describeSmtpError(cause) + '.'
			};
		}
	}

	const override = input?.smtp;
	const config = override ?? getSmtpConfig();
	const configured =
		Boolean(config.host) && Boolean(config.fromEmail) && (override ? true : config.enabled);
	if (!configured) {
		return {
			sent: false,
			reason:
				config.enabled || override
					? 'Add an SMTP host and a valid sender address first.'
					: 'SMTP is disabled. Enter the server details, enable outgoing email, and save — or use Test connection inside the form to check unsaved values.',
		};
	}

	const transport = override ? createTransporter(config) : getTransport();
	if (!transport) return { sent: false, reason: 'SMTP is disabled.' };

	try {
		await transport.verify();
		return { sent: true };
	} catch (cause) {
		console.error('SMTP verification failed.', cause);
		return {
			sent: false,
			reason:
				'The SMTP server could not be reached or rejected the login. Check the host, port, TLS settings, username, and password' +
				describeSmtpError(cause) +
				'.',
		};
	} finally {
		if (override) closeTransport({ transporter: transport });
	}
};

/** Backwards-compatible SMTP-only wrapper around {@link verifyMailConnection}. */
export const verifySmtpConnection = async (override?: SmtpConfig): Promise<EmailSendResult> =>
	verifyMailConnection({ provider: 'smtp', smtp: override });

/** Every event toggle paired with the setting key that controls it. */
export const emailEventSettings = () =>
	EMAIL_EVENTS.map((event) => ({
		key: event.key as SettingKey,
		label: event.label,
		description: event.description,
		enabled: getBool(event.key),
	}));
