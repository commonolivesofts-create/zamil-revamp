import { sendSuccess } from '../../../../shared/responses/apiResponse.js';

const CSV_HEADERS = Object.freeze([
  'id',
  'ref_no',
  'division_id',
  'employee_name',
  'embassy',
  'subject',
  'status',
  'letter_date',
  'created_at',
  'updated_at',
]);

const escapeCsvCell = (value) =>
  `"${String(value ?? '')
    .replace(/^[=+@-]/, (prefix) => `'${prefix}`)
    .replace(/"/g, '""')}"`;

export function createVisitingVisaController({ service }) {
  return {
    list: async (req, res) => {
      const { total, items } = await service.list(req.query);
      const { page = 1, limit = 10 } = req.query;

      sendSuccess(res, {
        pagination: {
          total_records: total,
          total_pages: limit ? Math.ceil(total / limit) : 1,
          current_page: page,
          limit,
        },
        letters: items,
      });
    },

    get: async (req, res) => sendSuccess(res, await service.get(req.params.id)),

    create: async (req, res) => sendSuccess(res, await service.create(req.auth, req.body), 201),

    update: async (req, res) =>
      sendSuccess(res, await service.update(req.auth, req.params.id, req.body)),

    remove: async (req, res) => sendSuccess(res, await service.remove(req.auth, req.params.id)),

    employees: async (req, res) => sendSuccess(res, await service.employees(req.query)),

    employee: async (req, res) =>
      sendSuccess(res, await service.employee(req.params.employeeNumber)),

    options: async (_req, res) => sendSuccess(res, service.options()),

    print: async (req, res) => sendSuccess(res, await service.print(req.params.id)),

    export: async (req, res) => {
      const { items } = await service.list({
        ...req.query,
        limit: 0,
      });

      const csv = [
        CSV_HEADERS.join(','),
        ...items.map((row) => CSV_HEADERS.map((column) => escapeCsvCell(row[column])).join(',')),
      ].join('\r\n');

      res
        .type('text/csv')
        .attachment(
          `business_visa_letters_${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}.csv`,
        )
        .send(csv);
    },
  };
}
