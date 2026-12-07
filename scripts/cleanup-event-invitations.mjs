import { registrationOpen, replacementOpen } from "./registration-window.generated.mjs";
export async function cleanupEventInvitations(client) {
  return client.begin(async (tx) => {
    const candidates =
      await tx`select distinct et.event_key as id from event_teams et join event_invitations i on i.team_id = et.id order by et.event_key`;
    let removed = 0;
    for (const { id } of candidates) {
      const [event] =
        await tx`select data, visible from site_content where id = ${id} and kind = 'events' for update`;
      if (event?.visible && registrationOpen(event.data)) continue;
      const result =
        event?.visible && replacementOpen(event.data)
          ? await tx`delete from event_invitations where event_key = ${id} and (replacement=false or team_id in (select id from event_teams where status<>'confirmed'))`
          : await tx`delete from event_invitations where event_key = ${id}`;
      removed += result.count;
      await tx`update event_teams set status = 'cancelled' where event_key = ${id} and status = 'pending'`;
    }
    return removed;
  });
}
