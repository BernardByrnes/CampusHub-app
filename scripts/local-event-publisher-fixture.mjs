// This is not a migration or a production role provisioner. It adapts only
// the prior exact owned synthetic governance fixture for this exercise.
import { createHash } from "node:crypto";

export function eventPublisherGovernanceFixture(previousBytes) {
  if(createHash("sha256").update(previousBytes).digest("hex")!=="7ac25d934a5328ed90ba657eb10c2554e05c830117345f271119f788739fcd69") {
    throw new Error("Exact reviewed fictional source fixture required");
  }
  let sql=previousBytes.toString("utf8").replace(/\r\n/g,"\n");
  function replace(before,after,count=1){
    if(sql.split(before).length!==count+1)throw new Error("Expected exact governance fixture shape");
    sql=sql.replaceAll(before,()=>after);
  }
  replace("'grant_invite','revoke_invite','close_term'","'grant_invite','revoke_invite','grant_event_publish','revoke_event_publish','close_term'",2);
  replace("ms.module IN ('tenant','publication','verification')","ms.module IN ('tenant','publication','verification','event')");
  replace("g.module_scope='publication' AND g.capability IN ('publication.create','publication.edit','publication.publish') ORDER BY g.id FOR UPDATE;",
    "((g.module_scope='publication' AND g.capability IN ('publication.create','publication.edit','publication.publish')) OR (g.module_scope='event' AND g.capability='event.manage')) ORDER BY g.id FOR UPDATE;");
  replace("invite_count integer; publish_enabled boolean;", "invite_count integer; event_count integer; event_live integer; event_enabled boolean; event_state text:='not_granted'; publish_enabled boolean;");
  replace("SELECT count(*)::integer INTO invite_count", `
    SELECT EXISTS(SELECT 1 FROM public.tenant_module_states ms WHERE ms.tenant_id=tid AND ms.module='event' AND ms.enabled AND ms.version>0) INTO event_enabled;
    SELECT count(*)::integer,count(*) FILTER(WHERE g.expires_at>now_value AND g.expires_at<=term_value.ends_at)::integer INTO event_count,event_live
    FROM public.role_grants g WHERE g.tenant_id=tid AND g.guild_term_id=term_value.id AND g.membership_id=p.delegate_membership_id AND
      g.module_scope='event' AND g.role='publisher' AND g.capability='event.manage' AND g.revoked_at IS NULL;
    IF event_count=1 THEN
      IF eligible AND event_enabled AND event_live=1 THEN event_state:='current';END IF;
      commands:=array_append(commands,'revoke_event_publish');
    ELSIF event_count=0 AND eligible AND event_enabled THEN commands:=array_append(commands,'grant_event_publish');END IF;
    SELECT count(*)::integer INTO invite_count`.slice(1));
  replace("'publishing',pub_state,'invites'", "'publishing',pub_state,'eventPublishing',event_state,'invites'");
  replace(" ELSIF resolved_command='grant_invite' THEN", ` ELSIF resolved_command='grant_event_publish' THEN
  INSERT INTO public.role_grants(tenant_id,guild_term_id,membership_id,role,capability,module_scope,expires_at)
  VALUES(tid,term_key,p.delegate_membership_id,'publisher','event.manage','event',term_value.ends_at) RETURNING id INTO one_id;
  ids:=ARRAY[one_id];
 ELSIF resolved_command='revoke_event_publish' THEN
  UPDATE public.role_grants g SET revoked_at=now_value,updated_at=greatest(now_value,g.updated_at+interval '1 microsecond')
  WHERE g.tenant_id=tid AND g.guild_term_id=term_key AND g.membership_id=p.delegate_membership_id AND g.module_scope='event'
    AND g.role='publisher' AND g.capability='event.manage' AND g.revoked_at IS NULL RETURNING id INTO one_id;
  IF one_id IS NULL THEN RAISE EXCEPTION 'Fictional event revoke failed'; END IF;ids:=ARRAY[one_id];
 ELSIF resolved_command='grant_invite' THEN`);
  // Project only the latest committed settings change already stored in the
  // guarded tenant history. No raw identifiers or new routine/table access.
  replace("pending_json jsonb;","pending_json jsonb;last_change_json jsonb;");
  replace(" RETURN jsonb_build_object('tenant',slug_value",`
   SELECT jsonb_build_object('command',h.command,'operator',o.kind,'recordedAt',h.recorded_at,'version',h.new_version)
    INTO last_change_json FROM public.local_governance_history h
    JOIN public.local_governance_operators o ON o.tenant_id=h.tenant_id AND o.membership_id=h.actor_member_id
    WHERE h.tenant_id=tid AND h.new_version=st AND h.recorded_at<=now_value;
   RETURN jsonb_build_object('tenant',slug_value`.slice(1));
  replace("'pending',pending_json,'commands'", "'pending',pending_json,'lastChange',last_change_json,'commands'");
  return `DO $mode$ BEGIN
    IF current_database() !~ '^campushub_local_governance_[a-f0-9]{16}_auth_test$' THEN
      RAISE EXCEPTION 'Event publisher fixture requires the disposable governance exercise';
    END IF;
  END $mode$;\n`+sql;
}
