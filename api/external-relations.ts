// /api/external-relations
//   GET                  sponsors, partners and speakers, and the events → { relations, events }
//   PUT                  add an event { name } → { events }
//   POST                 create { name, type, valueProvided?, bountyMyr?, opsMyr?,
//                        sponsorshipFormUrl?, proofOfPaymentUrl?, project?, notes? } → { relation }
//                        notes: Markdown for the page body
//   PATCH  ?id=<page id> edit any of those fields (and project) except notes → { relation }
//                        (notes are the page body: GET/PUT /api/event-content)
//   DELETE ?id=<page id> move to Notion's trash → { ok: true }

import { requireCommittee } from './_lib/auth.js';
import {
  addRelationEvent,
  createExternalRelation,
  deleteExternalRelation,
  loadExternalRelations,
  loadRelationEvents,
  updateExternalRelation,
} from './_lib/externalRelations.js';
import { jsonBody, pageIdParam, sendJson, withHandler } from './_lib/http.js';

export default withHandler(
  ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  async (req, res) => {
    if (!(await requireCommittee(req, res))) return;

    switch (req.method) {
      case 'POST':
        sendJson(res, 201, { relation: await createExternalRelation(jsonBody(req)) });
        return;
      case 'PUT':
        sendJson(res, 200, { events: await addRelationEvent(jsonBody(req).name) });
        return;
      case 'PATCH':
        sendJson(res, 200, { relation: await updateExternalRelation(pageIdParam(req), jsonBody(req)) });
        return;
      case 'DELETE':
        await deleteExternalRelation(pageIdParam(req));
        sendJson(res, 200, { ok: true });
        return;
      default:
        {
        const [relations, events] = await Promise.all([loadExternalRelations(), loadRelationEvents()]);
        sendJson(res, 200, { relations, events });
      }
    }
  },
  'external-relations',
);
