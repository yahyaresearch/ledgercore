import { randomUUID } from 'node:crypto';
import { escapeCsvCell } from './crm_pipeline.ts';

export type TicketPriority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
export type TicketStatus = 'OPEN' | 'IN_PROGRESS' | 'WAITING' | 'RESOLVED' | 'CLOSED';
export type TaskPriority = 'LOW' | 'MEDIUM' | 'HIGH';
export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'DONE';

export interface CrmTicket {
  id: string;
  ticketNumber: string;
  subject: string;
  description: string;
  customerName: string;
  customerEmail: string;
  priority: TicketPriority;
  status: TicketStatus;
  assignee: string;
  relatedQuoteId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateTicketInput {
  subject: string;
  description?: string;
  customerName: string;
  customerEmail?: string;
  priority?: TicketPriority;
  assignee?: string;
  relatedQuoteId?: string | null;
}

export interface UpdateTicketInput {
  subject?: string;
  description?: string;
  priority?: TicketPriority;
  status?: TicketStatus;
  assignee?: string;
}

export interface CrmTask {
  id: string;
  title: string;
  description: string;
  dueDate: string;
  priority: TaskPriority;
  status: TaskStatus;
  assignee: string;
  leadId: string | null;
  ticketId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateTaskInput {
  title: string;
  description?: string;
  dueDate?: string;
  priority?: TaskPriority;
  status?: TaskStatus;
  assignee?: string;
  leadId?: string | null;
  ticketId?: string | null;
}

export interface UpdateTaskInput {
  title?: string;
  description?: string;
  dueDate?: string;
  priority?: TaskPriority;
  status?: TaskStatus;
  assignee?: string;
}

export class TicketsTasksEngine {
  private readonly tickets = new Map<string, CrmTicket>();
  private readonly tasks = new Map<string, CrmTask>();
  private ticketSeq = 2001;

  createTicket(input: CreateTicketInput): CrmTicket {
    const subject = input.subject?.trim();
    const customerName = input.customerName?.trim();
    if (!subject) {
      throw new Error('Ticket subject is required');
    }
    if (!customerName) {
      throw new Error('Ticket customerName is required');
    }
    const now = new Date().toISOString();
    const ticket: CrmTicket = {
      id: randomUUID(),
      ticketNumber: `TKT-${this.ticketSeq++}`,
      subject,
      description: input.description?.trim() ?? '',
      customerName,
      customerEmail: input.customerEmail?.trim() ?? '',
      priority: input.priority ?? 'MEDIUM',
      status: 'OPEN',
      assignee: input.assignee?.trim() || 'Unassigned',
      relatedQuoteId: input.relatedQuoteId ?? null,
      createdAt: now,
      updatedAt: now,
    };
    this.tickets.set(ticket.id, ticket);
    return ticket;
  }

  listTickets(status?: TicketStatus): CrmTicket[] {
    let items = Array.from(this.tickets.values());
    if (status) {
      items = items.filter((t) => t.status === status);
    }
    return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  getTicket(id: string): CrmTicket | null {
    return this.tickets.get(id) ?? null;
  }

  updateTicket(id: string, input: UpdateTicketInput): CrmTicket {
    const existing = this.tickets.get(id);
    if (!existing) {
      throw new Error(`Ticket not found: ${id}`);
    }
    const updated: CrmTicket = {
      ...existing,
      subject: input.subject !== undefined ? input.subject.trim() : existing.subject,
      description: input.description !== undefined ? input.description.trim() : existing.description,
      priority: input.priority ?? existing.priority,
      status: input.status ?? existing.status,
      assignee: input.assignee !== undefined ? input.assignee.trim() : existing.assignee,
      updatedAt: new Date().toISOString(),
    };
    this.tickets.set(id, updated);
    return updated;
  }

  deleteTicket(id: string): boolean {
    return this.tickets.delete(id);
  }

  createTask(input: CreateTaskInput): CrmTask {
    const title = input.title?.trim();
    if (!title) {
      throw new Error('Task title is required');
    }
    const now = new Date().toISOString();
    const task: CrmTask = {
      id: randomUUID(),
      title,
      description: input.description?.trim() ?? '',
      dueDate: input.dueDate?.trim() ?? '',
      priority: input.priority ?? 'MEDIUM',
      status: input.status ?? 'TODO',
      assignee: input.assignee?.trim() || 'Unassigned',
      leadId: input.leadId ?? null,
      ticketId: input.ticketId ?? null,
      createdAt: now,
      updatedAt: now,
    };
    this.tasks.set(task.id, task);
    return task;
  }

  listTasks(status?: TaskStatus): CrmTask[] {
    let items = Array.from(this.tasks.values());
    if (status) {
      items = items.filter((t) => t.status === status);
    }
    return items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  getTask(id: string): CrmTask | null {
    return this.tasks.get(id) ?? null;
  }

  updateTask(id: string, input: UpdateTaskInput): CrmTask {
    const existing = this.tasks.get(id);
    if (!existing) {
      throw new Error(`Task not found: ${id}`);
    }
    const updated: CrmTask = {
      ...existing,
      title: input.title !== undefined ? input.title.trim() : existing.title,
      description: input.description !== undefined ? input.description.trim() : existing.description,
      dueDate: input.dueDate !== undefined ? input.dueDate.trim() : existing.dueDate,
      priority: input.priority ?? existing.priority,
      status: input.status ?? existing.status,
      assignee: input.assignee !== undefined ? input.assignee.trim() : existing.assignee,
      updatedAt: new Date().toISOString(),
    };
    this.tasks.set(id, updated);
    return updated;
  }

  deleteTask(id: string): boolean {
    return this.tasks.delete(id);
  }

  exportTicketsCsv(): string {
    const headers = [
      'id',
      'ticket_number',
      'subject',
      'customer_name',
      'priority',
      'status',
      'assignee',
      'created_at',
    ];
    const rows = this.listTickets().map((t) =>
      [
        t.id,
        t.ticketNumber,
        t.subject,
        t.customerName,
        t.priority,
        t.status,
        t.assignee,
        t.createdAt,
      ]
        .map(escapeCsvCell)
        .join(','),
    );
    return [headers.join(','), ...rows].join('\n');
  }

  exportTasksCsv(): string {
    const headers = [
      'id',
      'title',
      'due_date',
      'priority',
      'status',
      'assignee',
      'created_at',
    ];
    const rows = this.listTasks().map((t) =>
      [t.id, t.title, t.dueDate, t.priority, t.status, t.assignee, t.createdAt]
        .map(escapeCsvCell)
        .join(','),
    );
    return [headers.join(','), ...rows].join('\n');
  }
}
