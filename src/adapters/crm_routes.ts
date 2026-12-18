import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  CrmPipelineEngine,
  isValidLeadStage,
  type ActivityType,
  type CreateLeadInput,
  type LeadStage,
  type UpdateLeadInput,
} from '../domain/crm_pipeline.ts';
import {
  QuotesBillingEngine,
  isValidQuoteStatus,
  type CreateQuoteInput,
  type CreateReceiptInput,
  type QuoteStatus,
  type UpdateQuoteInput,
} from '../domain/quotes_billing.ts';
import {
  TicketsTasksEngine,
  type CreateTaskInput,
  type CreateTicketInput,
  type TaskStatus,
  type TicketStatus,
  type UpdateTaskInput,
  type UpdateTicketInput,
} from '../domain/tickets_tasks.ts';
import type { LedgerService } from '../ledger.ts';
import type { LedgerStorage } from '../storage.ts';

export interface CrmModuleContext {
  pipeline: CrmPipelineEngine;
  quotesBilling: QuotesBillingEngine;
  ticketsTasks: TicketsTasksEngine;
  ledger: LedgerService;
  storage: LedgerStorage;
}

const defaultCrmEngines = {
  pipeline: new CrmPipelineEngine(),
  quotesBilling: new QuotesBillingEngine(),
  ticketsTasks: new TicketsTasksEngine(),
};

function sendCsv(res: ServerResponse, filename: string, csv: string): void {
  const buf = Buffer.from(csv, 'utf8');
  res.writeHead(200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${filename}"`,
    'Content-Length': buf.length,
  });
  res.end(buf);
}

export async function handleCrmRoutes(
  req: IncomingMessage,
  res: ServerResponse,
  method: string,
  pathname: string,
  parsedUrl: URL,
  readJsonBody: <T>(req: IncomingMessage) => Promise<T>,
  sendJson: (res: ServerResponse, statusCode: number, payload: unknown) => void,
  deps: { ledger: LedgerService; storage: LedgerStorage },
): Promise<boolean> {
  if (!pathname.startsWith('/api/crm/')) {
    return false;
  }

  const { pipeline, quotesBilling, ticketsTasks } = defaultCrmEngines;

  if (method === 'GET' && pathname === '/api/crm/summary') {
    const pipelineSummary = pipeline.getPipelineSummary();
    const quotes = quotesBilling.listQuotes();
    const tickets = ticketsTasks.listTickets();
    const tasks = ticketsTasks.listTasks();
    const receipts = quotesBilling.listReceipts();
    sendJson(res, 200, {
      pipeline: pipelineSummary,
      counts: {
        leads: pipelineSummary.totalLeads,
        quotes: quotes.length,
        convertedQuotes: quotes.filter((q) => q.status === 'CONVERTED').length,
        ticketsOpen: tickets.filter((t) => t.status === 'OPEN' || t.status === 'IN_PROGRESS').length,
        tasksTodo: tasks.filter((t) => t.status !== 'DONE').length,
        receipts: receipts.length,
      },
    });
    return true;
  }

  // --- Leads ---
  if (method === 'GET' && pathname === '/api/crm/leads/export') {
    sendCsv(res, 'crm_leads.csv', pipeline.exportLeadsCsv());
    return true;
  }

  if (method === 'GET' && pathname === '/api/crm/leads') {
    const stageParam = parsedUrl.searchParams.get('stage') ?? undefined;
    const search = parsedUrl.searchParams.get('search') ?? undefined;
    const stage: LeadStage | undefined =
      stageParam && isValidLeadStage(stageParam) ? stageParam : undefined;
    sendJson(res, 200, { leads: pipeline.listLeads({ stage, search }) });
    return true;
  }

  if (method === 'POST' && pathname === '/api/crm/leads') {
    const body = await readJsonBody<CreateLeadInput>(req);
    const lead = pipeline.createLead(body);
    sendJson(res, 201, { lead });
    return true;
  }

  const leadMatch = pathname.match(/^\/api\/crm\/leads\/([^/]+)$/);
  if (leadMatch) {
    const id = decodeURIComponent(leadMatch[1]);
    if (method === 'GET') {
      const lead = pipeline.getLead(id);
      if (!lead) {
        sendJson(res, 404, { error: `Lead not found: ${id}` });
        return true;
      }
      sendJson(res, 200, { lead, activities: pipeline.listActivities(id) });
      return true;
    }
    if (method === 'PUT') {
      const body = await readJsonBody<UpdateLeadInput & { actor?: string }>(req);
      const lead = pipeline.updateLead(id, body, body.actor ?? 'Web User');
      sendJson(res, 200, { lead });
      return true;
    }
    if (method === 'DELETE') {
      const deleted = pipeline.deleteLead(id);
      if (!deleted) {
        sendJson(res, 404, { error: `Lead not found: ${id}` });
        return true;
      }
      sendJson(res, 200, { deleted: true, id });
      return true;
    }
  }

  const leadActMatch = pathname.match(/^\/api\/crm\/leads\/([^/]+)\/activities$/);
  if (leadActMatch) {
    const leadId = decodeURIComponent(leadActMatch[1]);
    if (method === 'GET') {
      sendJson(res, 200, { activities: pipeline.listActivities(leadId) });
      return true;
    }
    if (method === 'POST') {
      const body = await readJsonBody<{
        activityType?: ActivityType;
        summary: string;
        details?: string;
        authorName?: string;
      }>(req);
      const activity = pipeline.addActivity(leadId, body);
      sendJson(res, 201, { activity });
      return true;
    }
  }

  // --- Quotes & Receipts ---
  if (method === 'GET' && pathname === '/api/crm/quotes/export') {
    sendCsv(res, 'crm_quotes.csv', quotesBilling.exportQuotesCsv());
    return true;
  }

  if (method === 'GET' && pathname === '/api/crm/quotes') {
    const statusParam = parsedUrl.searchParams.get('status') ?? undefined;
    const status: QuoteStatus | undefined =
      statusParam && isValidQuoteStatus(statusParam) ? statusParam : undefined;
    sendJson(res, 200, { quotes: quotesBilling.listQuotes(status) });
    return true;
  }

  if (method === 'POST' && pathname === '/api/crm/quotes') {
    const body = await readJsonBody<CreateQuoteInput>(req);
    const quote = quotesBilling.createQuote(body);
    sendJson(res, 201, { quote });
    return true;
  }

  const quoteConvertMatch = pathname.match(/^\/api\/crm\/quotes\/([^/]+)\/convert$/);
  if (quoteConvertMatch && method === 'POST') {
    const id = decodeURIComponent(quoteConvertMatch[1]);
    const body = await readJsonBody<{
      receivableAccountCode?: string;
      revenueAccountCode?: string;
      taxAccountCode?: string;
      entryDate?: string;
    }>(req);
    const result = quotesBilling.convertQuoteToInvoiceJournal(
      id,
      deps.ledger,
      deps.storage,
      body,
    );
    sendJson(res, 200, result);
    return true;
  }

  const quoteMatch = pathname.match(/^\/api\/crm\/quotes\/([^/]+)$/);
  if (quoteMatch) {
    const id = decodeURIComponent(quoteMatch[1]);
    if (method === 'GET') {
      const quote = quotesBilling.getQuote(id);
      if (!quote) {
        sendJson(res, 404, { error: `Quote not found: ${id}` });
        return true;
      }
      sendJson(res, 200, { quote });
      return true;
    }
    if (method === 'PUT') {
      const body = await readJsonBody<UpdateQuoteInput>(req);
      const quote = quotesBilling.updateQuote(id, body);
      sendJson(res, 200, { quote });
      return true;
    }
    if (method === 'DELETE') {
      const deleted = quotesBilling.deleteQuote(id);
      if (!deleted) {
        sendJson(res, 404, { error: `Quote not found: ${id}` });
        return true;
      }
      sendJson(res, 200, { deleted: true, id });
      return true;
    }
  }

  if (method === 'GET' && pathname === '/api/crm/receipts') {
    sendJson(res, 200, { receipts: quotesBilling.listReceipts() });
    return true;
  }

  if (method === 'POST' && pathname === '/api/crm/receipts') {
    const body = await readJsonBody<CreateReceiptInput>(req);
    const receipt = quotesBilling.createReceipt(body);
    sendJson(res, 201, { receipt });
    return true;
  }

  const receiptMatch = pathname.match(/^\/api\/crm\/receipts\/([^/]+)$/);
  if (receiptMatch && method === 'GET') {
    const id = decodeURIComponent(receiptMatch[1]);
    const receipt = quotesBilling.getReceipt(id);
    if (!receipt) {
      sendJson(res, 404, { error: `Receipt not found: ${id}` });
      return true;
    }
    sendJson(res, 200, { receipt });
    return true;
  }

  // --- Tickets ---
  if (method === 'GET' && pathname === '/api/crm/tickets/export') {
    sendCsv(res, 'crm_tickets.csv', ticketsTasks.exportTicketsCsv());
    return true;
  }

  if (method === 'GET' && pathname === '/api/crm/tickets') {
    const status = (parsedUrl.searchParams.get('status') ?? undefined) as TicketStatus | undefined;
    sendJson(res, 200, { tickets: ticketsTasks.listTickets(status) });
    return true;
  }

  if (method === 'POST' && pathname === '/api/crm/tickets') {
    const body = await readJsonBody<CreateTicketInput>(req);
    const ticket = ticketsTasks.createTicket(body);
    sendJson(res, 201, { ticket });
    return true;
  }

  const ticketMatch = pathname.match(/^\/api\/crm\/tickets\/([^/]+)$/);
  if (ticketMatch) {
    const id = decodeURIComponent(ticketMatch[1]);
    if (method === 'GET') {
      const ticket = ticketsTasks.getTicket(id);
      if (!ticket) {
        sendJson(res, 404, { error: `Ticket not found: ${id}` });
        return true;
      }
      sendJson(res, 200, { ticket });
      return true;
    }
    if (method === 'PUT') {
      const body = await readJsonBody<UpdateTicketInput>(req);
      const ticket = ticketsTasks.updateTicket(id, body);
      sendJson(res, 200, { ticket });
      return true;
    }
    if (method === 'DELETE') {
      const deleted = ticketsTasks.deleteTicket(id);
      if (!deleted) {
        sendJson(res, 404, { error: `Ticket not found: ${id}` });
        return true;
      }
      sendJson(res, 200, { deleted: true, id });
      return true;
    }
  }

  // --- Tasks ---
  if (method === 'GET' && pathname === '/api/crm/tasks/export') {
    sendCsv(res, 'crm_tasks.csv', ticketsTasks.exportTasksCsv());
    return true;
  }

  if (method === 'GET' && pathname === '/api/crm/tasks') {
    const status = (parsedUrl.searchParams.get('status') ?? undefined) as TaskStatus | undefined;
    sendJson(res, 200, { tasks: ticketsTasks.listTasks(status) });
    return true;
  }

  if (method === 'POST' && pathname === '/api/crm/tasks') {
    const body = await readJsonBody<CreateTaskInput>(req);
    const task = ticketsTasks.createTask(body);
    sendJson(res, 201, { task });
    return true;
  }

  const taskMatch = pathname.match(/^\/api\/crm\/tasks\/([^/]+)$/);
  if (taskMatch) {
    const id = decodeURIComponent(taskMatch[1]);
    if (method === 'GET') {
      const task = ticketsTasks.getTask(id);
      if (!task) {
        sendJson(res, 404, { error: `Task not found: ${id}` });
        return true;
      }
      sendJson(res, 200, { task });
      return true;
    }
    if (method === 'PUT') {
      const body = await readJsonBody<UpdateTaskInput>(req);
      const task = ticketsTasks.updateTask(id, body);
      sendJson(res, 200, { task });
      return true;
    }
    if (method === 'DELETE') {
      const deleted = ticketsTasks.deleteTask(id);
      if (!deleted) {
        sendJson(res, 404, { error: `Task not found: ${id}` });
        return true;
      }
      sendJson(res, 200, { deleted: true, id });
      return true;
    }
  }

  return false;
}
