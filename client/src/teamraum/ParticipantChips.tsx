import "./mag.css";
import { Users } from "lucide-react";
import {
  participantAccessLabels,
  type Conversation,
  type Person,
} from "@shared/teamraum";

/** Who else takes part in a conversation, and in which role. */
export default function ParticipantChips({
  conversation,
  people,
}: {
  conversation: Conversation;
  people: Person[];
}) {
  const entries = (conversation.participants ?? []).flatMap(entry => {
    const person = people.find(p => p.id === entry.personId);
    return person ? [{ person, access: entry.access }] : [];
  });
  if (!entries.length) return null;
  return (
    <div className="participant-chips" aria-label="Weitere Teilnehmende">
      <Users size={12} aria-hidden />
      {entries.map(({ person, access }) => (
        <span
          key={person.id}
          className={`participant-chip ${access}`}
          title={`${person.name}: ${participantAccessLabels[access]}`}
        >
          {person.name}
          <em>{participantAccessLabels[access]}</em>
        </span>
      ))}
    </div>
  );
}
