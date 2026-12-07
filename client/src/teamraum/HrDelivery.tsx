import { useState } from "react";
import { Link } from "wouter";
import {
  Send,
  ShieldCheck,
  Check,
  ArrowRight,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import type { HrVersion } from "@shared/hr";
import { formatDate } from "@shared/teamraum";
import { useApp } from "./store";
import { Badge, Button, Modal } from "./ui";
import "./collaboration.css";
export default function HrDelivery({
  conversationId,
  version,
  archived = false,
}: {
  conversationId: string;
  version: HrVersion;
  archived?: boolean;
}) {
  const { isDemo, auth, submitToHr, hrBusy } = useApp();
  const [open, setOpen] = useState(false);
  const utils = trpc.useUtils();
  const submissions = trpc.portal.submissions.useQuery(undefined, {
    enabled: !isDemo && !!auth.user,
    retry: false,
    refetchOnWindowFocus: true,
  });
  const access = trpc.portal.invitations.useQuery(undefined, {
    enabled: !isDemo && !!auth.user,
    retry: false,
  });
  const activeHr =
    access.data?.filter(a => a.role === "hr" && a.status === "active") || [];
  const sent = submissions.data?.find(
    s => s.conversationId === conversationId && s.version === version.version
  );
  return (
    <section className="collab-submission-card">
      <h3>
        <ShieldCheck size={15} /> Geschützter HR-Eingang
      </h3>
      <p>
        Nur die finale Version {version.version} wird intern bereitgestellt.
        Keine privaten Notizen und kein interner Korrekturentwurf.
      </p>
      {sent ? (
        <div className="collab-submission-status">
          <Badge
            tone={
              sent.status === "received"
                ? "sage"
                : sent.status === "needs_changes"
                  ? "amber"
                  : "blue"
            }
          >
            {sent.status === "received"
              ? "Durch HR empfangen"
              : sent.status === "needs_changes"
                ? "HR bittet um Ergänzung"
                : "Übergeben · Empfang offen"}
          </Badge>
          <p>
            Übergeben am {formatDate(sent.submittedAt)}
            {sent.respondedAt
              ? ` · Rückmeldung am ${formatDate(sent.respondedAt)}`
              : ""}
          </p>
          {sent.response && (
            <p>
              <strong>HR-Rückmeldung:</strong> {sent.response}
            </p>
          )}
          {sent.respondedBy && <small>{sent.respondedBy}</small>}
          {sent.status === "needs_changes" && (
            <p>
              Erstelle eine begründete Korrekturversion und lasse sie erneut
              durch die Mitarbeitenden prüfen. Diese Version bleibt unverändert.
            </p>
          )}
        </div>
      ) : isDemo ? (
        <p className="collab-inline-note">
          Echte HR-Zugriffe und Übergaben sind im angemeldeten Arbeitsbereich
          verfügbar.
        </p>
      ) : submissions.isLoading || access.isLoading ? (
        <p role="status">HR-Zugriffe werden geprüft …</p>
      ) : submissions.isError || access.isError ? (
        <>
          <p>Der HR-Eingang konnte nicht geladen werden.</p>
          <Button
            variant="secondary"
            onClick={() => {
              void submissions.refetch();
              void access.refetch();
            }}
          >
            Erneut laden
          </Button>
        </>
      ) : activeHr.length === 0 ? (
        <>
          <p>
            Noch kein freigegebener HR-Zugang. Lade eine HR-Person ein und
            bestätige ihr Konto.
          </p>
          <Link href="/zugriffe" className="btn secondary">
            HR-Zugang einrichten
            <ArrowRight size={14} />
          </Link>
        </>
      ) : (
        <Button disabled={hrBusy || archived} onClick={() => setOpen(true)}>
          <Send size={14} />
          Version {version.version} an HR übergeben
        </Button>
      )}
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`Version ${version.version} im HR-Eingang bereitstellen?`}
        description={`${version.content.employeeName} · ${version.content.companyName}. Die finale Fassung wird für die ${activeHr.length} freigegebenen HR-Zugänge dieses Arbeitsbereichs zugänglich. Geteilte Gesprächsnotizen und private Notizen werden nicht mitgegeben.`}
      >
        <div className="info-box">
          <AlertCircle size={17} />
          <span>
            Dies ist eine tatsächliche interne Übergabe. Sie ist noch keine
            HR-Eingangsbestätigung. Die HR-Person muss den Eingang anschliessend
            bestätigen.
          </span>
        </div>
        <div className="modal-actions">
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Abbrechen
          </Button>
          <Button
            disabled={hrBusy}
            onClick={async () => {
              if (await submitToHr(conversationId, version.version)) {
                setOpen(false);
                toast.success(
                  "Finale Version im geschützten HR-Eingang bereitgestellt."
                );
                void utils.portal.submissions.invalidate();
              }
            }}
          >
            <Send size={14} />
            Jetzt an HR übergeben
          </Button>
        </div>
      </Modal>
    </section>
  );
}
