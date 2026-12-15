import { redirect } from '@sveltejs/kit';
import { getAuth, type AuthApi } from '#lib/server/auth/auth.ts';
import { hasAdmin, hasAdminUncached, setUserRole } from '#lib/server/auth/admin.ts';
import { user } from '#lib/server/db/auth.schema.ts';
import { db } from '#lib/server/db/index.ts';
import { mockAdapterAllowed, resetAdapter } from '#lib/server/panel/guarded-adapter.ts';
import { DEFAULT_PANEL_ADAPTER, PANEL_ADAPTERS, findPanelAdapter } from '#lib/adapter/registry.ts';
import { getPanelConfig, isSecurePanelUrl, loadSettings, updateSettings } from '#lib/server/config/settings.ts';
import { setupSchema } from '#lib/schemas.ts';
import { firstFormError } from '#lib/server/form-error.ts';
import { message, superValidate } from 'sveltekit-superforms/server';
import { zod4 } from 'sveltekit-superforms/adapters';
import { eq } from 'drizzle-orm';
import type { Actions, PageServerLoad } from './$types';

let setupChain: Promise<unknown> = Promise.resolve();
const withSetupLock = <T>(work: () => Promise<T>): Promise<T> => {
	const run = setupChain.then(work, work);
	setupChain = run.then(
		() => undefined,
		() => undefined,
	);
	return run;
};

const isValidLogo = (logo: string): boolean =>
	!logo ||
	/^https?:\/\//i.test(logo) ||
	(/^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(logo) && logo.length <= 1_400_000);

export const load: PageServerLoad = async () => {
	if (await hasAdmin()) {
		redirect(302, '/admin');
	}

	const panel = getPanelConfig();
	const allowMock = mockAdapterAllowed();
	// In production the mock adapter must never be the silent setup default:
	// it is disabled at runtime and broke every login for fresh installs.
	const adapters = PANEL_ADAPTERS.filter((adapter) => allowMock || adapter.id !== 'mock');
	const currentAdapter = findPanelAdapter(panel.adapter);
	const defaultAdapter =
		currentAdapter && adapters.some((adapter) => adapter.id === currentAdapter.id)
			? currentAdapter.id
			: allowMock
				? DEFAULT_PANEL_ADAPTER
				: (adapters[0]?.id ?? DEFAULT_PANEL_ADAPTER);

	return {
		adapters,
		mockAllowed: allowMock,
		setupForm: await superValidate(
			{
				name: '',
				email: '',
				password: '',
				confirmPassword: '',
				appName: 'Neoactyl',
				description: '',
				logo: '',
				adapter: defaultAdapter,
				panelUrl: panel.url ?? '',
				panelToken: '',
				panelClientToken: '',
			},
			zod4(setupSchema),
			{ id: 'setup' },
		),
		branding: {
			name: 'Neoactyl',
			logo: '',
		},
		panel: {
			adapter: panel.adapter,
			url: panel.url,
			tokenSet: Boolean(panel.token),
			clientTokenSet: Boolean(panel.clientToken),
		},
	};
};

export const actions: Actions = {
	setup: async (event) =>
		withSetupLock(async () => {
			const form = await superValidate(event.request, zod4(setupSchema), { id: 'setup' });

			if (await hasAdminUncached()) {
				return message(form, 'Setup has already been completed.', { status: 403 });
			}

			if (!form.valid) {
				return message(form, firstFormError(form), { status: 400 });
			}

			const { name, email, password, panelUrl, panelToken, panelClientToken } = form.data;
			const appName = form.data.appName || 'Neoactyl';
			const description = form.data.description || 'Game server management';
			const logo = form.data.logo.trim();
			const submittedAdapter = findPanelAdapter(form.data.adapter);
			if (form.data.adapter && !submittedAdapter) {
				return message(form, 'Choose a valid panel adapter.', { status: 400 });
			}
			const adapterDefinition = submittedAdapter ?? findPanelAdapter(DEFAULT_PANEL_ADAPTER)!;
			if (adapterDefinition.id === 'mock' && !mockAdapterAllowed()) {
				return message(
					form,
					'The mock adapter is disabled in production. Choose Calagopus or Pterodactyl, or set NEOACTYL_ALLOW_MOCK=1 and restart only for an explicit demo.',
					{ status: 400 },
				);
			}

			const existing = await db.select({ id: user.id }).from(user).where(eq(user.email, email)).limit(1);

			if (existing.length > 0) {
				return message(form, 'That email already exists. Sign in first.', { status: 400 });
			}

			if (adapterDefinition.requiresUrl && !isSecurePanelUrl(panelUrl)) {
				return message(
					form,
					`A valid https:// ${adapterDefinition.label} panel URL is required (http:// is only allowed for localhost).`,
					{ status: 400 },
				);
			}
			if (adapterDefinition.requiresToken && !panelToken) {
				return message(form, `A panel API token is required for ${adapterDefinition.label}.`, {
					status: 400,
				});
			}
			if (!isValidLogo(logo)) {
				return message(form, 'Logo must be an http(s) URL or a PNG/JPEG/GIF/WebP image.', {
					status: 400,
				});
			}

			let created: Awaited<ReturnType<AuthApi['signUpEmail']>>;

			try {
				created = await getAuth().api.signUpEmail({
					body: { name, email, password },
				});
			} catch {
				return message(form, 'Unable to create the administrator account.', { status: 400 });
			}

			if (await hasAdminUncached()) {
				return message(
					form,
					'Another administrator account was created first. Sign in with that account.',
					{ status: 409 },
				);
			}

			await setUserRole(created.user.id, 'admin');

			await updateSettings({
				'brand.name': appName,
				'brand.logo': logo,
				'brand.description': description,
				'panel.adapter': adapterDefinition.id,
				'panel.url': panelUrl,
				'panel.token': !panelToken ? getPanelConfig().token : panelToken,
				'panel.clientToken': !panelClientToken ? getPanelConfig().clientToken : panelClientToken,
			});
			await loadSettings(true);
			resetAdapter();

			redirect(303, '/admin');
		}),
};
