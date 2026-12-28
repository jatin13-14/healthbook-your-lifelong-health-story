import { useState } from "react";
import MedicalReportScanner from "./MedicalReportScanner";
import type { HealthRecord } from "@/hooks/useHealthRecords";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FileText, Stethoscope, Pill, Syringe, Activity, ArrowLeft, Trash2, Loader2, ExternalLink, Paperclip, Calendar, FileStack } from "lucide-react";
import { useHealthRecords } from "@/hooks/useHealthRecords";
import { useToast } from "@/hooks/use-toast";

const iconMap: Record<string, React.ComponentType<{ className?: string }>> = {
  "Doctor Visit": Stethoscope,
  "Lab Report": FileText,
  "Prescription": Pill,
  "Vaccination": Syringe,
  "Vitals": Activity,
};

const dateOpts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" };

export default function RecordsView({ onBack }: { onBack: () => void }) {
  const [activeRecord, setActiveRecord] = useState<HealthRecord | null>(null);
  const { records, isLoading, deleteRecord } = useHealthRecords();
  const { toast } = useToast();

  const handleDelete = async (id: string) => {
    try {
      await deleteRecord.mutateAsync(id);
      toast({ title: "Record deleted" });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      toast({ title: "Error", description: msg, variant: "destructive" });
    }
  };

  if (activeRecord) return <MedicalReportScanner key={activeRecord.id} record={activeRecord} onBack={() => setActiveRecord(null)} />;

  return (
    <div>
      <div className="mb-6 flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={onBack}><ArrowLeft className="h-4 w-4" /></Button>
        <h2 className="font-heading text-lg font-bold">All Health Records ({records.length})</h2>
      </div>
      {isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
      ) : records.length === 0 ? (
        <p className="py-12 text-center text-muted-foreground">No records yet. Add your first health record!</p>
      ) : (
        <div className="space-y-4">
          {records.map((r) => {
            const Icon = iconMap[r.type] || FileText;
            return (
              <div key={r.id} className="rounded-xl border bg-card p-4 transition-all hover:shadow-card">
                <div className="flex items-start gap-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border-2 border-primary bg-accent">
                    <Icon className="h-5 w-5 text-primary" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                      <h3 className="font-heading text-base font-bold">{r.title}</h3>
                      <div className="flex items-center gap-2">
                        <Badge variant="secondary" className="text-xs">{r.type}</Badge>
                        <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={() => handleDelete(r.id)}>
                          <Trash2 className="h-4 w-4 text-destructive" />
                        </Button>
                      </div>
                    </div>
                    <dl className="grid gap-2 text-sm">
                      <div className="flex items-start gap-2">
                        <dt className="text-muted-foreground shrink-0 w-24">Record date</dt>
                        <dd className="flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 text-muted-foreground" />
                          {new Date(r.record_date).toLocaleDateString("en-US", dateOpts)}
                        </dd>
                      </div>
                      <div className="flex items-start gap-2">
                        <dt className="text-muted-foreground shrink-0 w-24">Added on</dt>
                        <dd>{new Date(r.created_at).toLocaleDateString("en-US", dateOpts)}</dd>
                      </div>
                      {(r.description != null && r.description !== "") && (
                        <div className="flex items-start gap-2">
                          <dt className="text-muted-foreground shrink-0 w-24">Description</dt>
                          <dd className="text-muted-foreground whitespace-pre-wrap">{r.description}</dd>
                        </div>
                      )}
                      <div className="flex items-start gap-2">
                        <dt className="text-muted-foreground shrink-0 w-24 flex items-center gap-1">
                          <FileStack className="h-3.5 w-3.5" /> Document
                        </dt>
                        <dd>
                          {r.file_url ? (
                            <button
                              type="button"
                              onClick={() => setActiveRecord(r)}
                              className="inline-flex items-center gap-1.5 rounded-md border bg-muted/50 px-2.5 py-1.5 text-primary hover:bg-muted transition-colors"
                            >
                              <Paperclip className="h-3.5 w-3.5" />
                              <span>View report</span>
                              <ExternalLink className="h-3.5 w-3.5" />
                            </button>
                          ) : (
                            <span className="text-muted-foreground">No document uploaded</span>
                          )}
                        </dd>
                      </div>
                    </dl>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
