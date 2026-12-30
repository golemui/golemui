import type { AppHostDeclarations } from '@golemui/apps/agent';

const TEXT = { type: 'string' };
const TEXT_OR_NULL = { type: ['string', 'null'] };
const STATUS = { type: 'string', enum: ['open', 'sent'] };
const ID_ARGS = { type: 'object', properties: { id: TEXT }, required: ['id'] };
const LINE = {
  type: 'object',
  properties: { id: TEXT, product: TEXT, quantity: { type: 'integer' } },
};

/**
 * The requests that the host of `guiExampleApp` declares, with their args and their answers. The
 * requests of the running app in the spec give the same answers.
 */
export const EXAMPLE_REQUESTS = {
  'orders.list': {
    readOnly: true,
    args: { type: 'object', properties: { status: STATUS } },
    result: {
      type: 'array',
      items: {
        type: 'object',
        properties: { id: TEXT, customer: TEXT, date: TEXT, total: { type: 'number' } },
      },
    },
  },
  'orders.get': {
    readOnly: true,
    args: ID_ARGS,
    result: {
      type: 'object',
      properties: {
        id: TEXT,
        customerId: TEXT,
        status: STATUS,
        tracking: TEXT_OR_NULL,
        lines: { type: 'array', items: LINE },
      },
    },
  },
  'orders.save': {
    args: {
      type: 'object',
      properties: { id: TEXT, order: { type: 'object' } },
      required: ['id', 'order'],
    },
  },
  'orders.delete': { args: ID_ARGS },
  'customers.list': {
    readOnly: true,
    args: { type: 'object', properties: {} },
    result: {
      type: 'array',
      items: { type: 'object', properties: { id: TEXT, name: TEXT, email: TEXT } },
    },
  },
} satisfies AppHostDeclarations['requests'];
