import type { IncomingMessage, ServerResponse } from 'node:http';
import { CrudEntitiesService } from '../domain/crud_entities.ts';

export type JsonSender = (res: ServerResponse, status: number, payload: unknown) => void;
export type BodyReader = <T>(req: IncomingMessage) => Promise<T>;

interface CrudResourceHandlers {
    list: (workspaceId?: string) => unknown[];
    get: (id: string) => unknown | undefined;
    create: (body: Record<string, unknown>) => unknown;
    update: (id: string, body: Record<string, unknown>) => unknown | undefined;
    remove: (id: string) => boolean;
    itemKey: string;
    listKey: string;
}

const defaultCrudService = new CrudEntitiesService();

/**
 * Handles `/api/crud/*` REST routes for Accounts, Journals, Contacts,
 * Workspace Profiles, and Invoice Templates.
 * Returns `true` if the request was handled, `false` otherwise.
 */
export async function handleCrudRoutes(
    req: IncomingMessage,
    res: ServerResponse,
    method: string,
    pathname: string,
    parsedUrl: URL,
    readJsonBody: BodyReader,
    sendJson: JsonSender,
    service: CrudEntitiesService = defaultCrudService,
): Promise<boolean> {
    if (!pathname.startsWith('/api/crud/')) {
        return false;
    }

    const segments = pathname.slice('/api/crud/'.length).split('/').filter(Boolean);
    const resource = segments[0];
    const id = segments[1] ? decodeURIComponent(segments[1]) : undefined;

    const resources: Record<string, CrudResourceHandlers> = {
        accounts: {
            list: (ws) => service.listAccounts(ws),
            get: (itemId) => service.getAccount(itemId),
            create: (body) => service.createAccount(body as Parameters<CrudEntitiesService['createAccount']>[0]),
            update: (itemId, body) => service.updateAccount(itemId, body as Parameters<CrudEntitiesService['updateAccount']>[1]),
            remove: (itemId) => service.deleteAccount(itemId),
            itemKey: 'account',
            listKey: 'accounts',
        },
        journals: {
            list: (ws) => service.listJournals(ws),
            get: (itemId) => service.getJournal(itemId),
            create: (body) => service.createJournal(body as Parameters<CrudEntitiesService['createJournal']>[0]),
            update: (itemId, body) => service.updateJournal(itemId, body as Parameters<CrudEntitiesService['updateJournal']>[1]),
            remove: (itemId) => service.deleteJournal(itemId),
            itemKey: 'journal',
            listKey: 'journals',
        },
        contacts: {
            list: (ws) => service.listContacts(ws),
            get: (itemId) => service.getContact(itemId),
            create: (body) => service.createContact(body as Parameters<CrudEntitiesService['createContact']>[0]),
            update: (itemId, body) => service.updateContact(itemId, body as Parameters<CrudEntitiesService['updateContact']>[1]),
            remove: (itemId) => service.deleteContact(itemId),
            itemKey: 'contact',
            listKey: 'contacts',
        },
        profiles: {
            list: (ws) => service.listProfiles(ws),
            get: (itemId) => service.getProfile(itemId),
            create: (body) => service.createProfile(body as Parameters<CrudEntitiesService['createProfile']>[0]),
            update: (itemId, body) => service.updateProfile(itemId, body as Parameters<CrudEntitiesService['updateProfile']>[1]),
            remove: (itemId) => service.deleteProfile(itemId),
            itemKey: 'profile',
            listKey: 'profiles',
        },
        templates: {
            list: (ws) => service.listTemplates(ws),
            get: (itemId) => service.getTemplate(itemId),
            create: (body) => service.createTemplate(body as Parameters<CrudEntitiesService['createTemplate']>[0]),
            update: (itemId, body) => service.updateTemplate(itemId, body as Parameters<CrudEntitiesService['updateTemplate']>[1]),
            remove: (itemId) => service.deleteTemplate(itemId),
            itemKey: 'template',
            listKey: 'templates',
        },
    };

    const handler = resource ? resources[resource] : undefined;
    if (!handler) {
        sendJson(res, 404, { error: `Unknown CRUD resource: ${resource ?? ''}` });
        return true;
    }

    const workspaceId = parsedUrl.searchParams.get('workspaceId') ?? undefined;

    if (method === 'GET' && !id) {
        sendJson(res, 200, { [handler.listKey]: handler.list(workspaceId) });
        return true;
    }

    if (method === 'GET' && id) {
        const found = handler.get(id);
        if (!found) {
            sendJson(res, 404, { error: `${handler.itemKey} not found: ${id}` });
            return true;
        }
        sendJson(res, 200, { [handler.itemKey]: found });
        return true;
    }

    if (method === 'POST' && !id) {
        const body = await readJsonBody<Record<string, unknown>>(req);
        const created = handler.create(body);
        sendJson(res, 201, { [handler.itemKey]: created });
        return true;
    }

    if ((method === 'PUT' || method === 'PATCH') && id) {
        const body = await readJsonBody<Record<string, unknown>>(req);
        const updated = handler.update(id, body);
        if (!updated) {
            sendJson(res, 404, { error: `${handler.itemKey} not found: ${id}` });
            return true;
        }
        sendJson(res, 200, { [handler.itemKey]: updated });
        return true;
    }

    if (method === 'DELETE' && id) {
        const deleted = handler.remove(id);
        if (!deleted) {
            sendJson(res, 404, { error: `${handler.itemKey} not found: ${id}` });
            return true;
        }
        sendJson(res, 200, { deleted: true, id });
        return true;
    }

    sendJson(res, 405, { error: `Method ${method} not allowed for ${pathname}` });
    return true;
}
