import { useAuth } from "@/hooks/useAuth";
import { useQuery } from "@tanstack/react-query";
import { apiPatientsList } from "@/lib/api";
import { Users, Stethoscope, User } from "lucide-react";

export default function PatientsList() {
  const { user } = useAuth();
  const { data: patients, isLoading, error } = useQuery({
    queryKey: ["patients", user?.id],
    queryFn: () => (user?.id ? apiPatientsList(user.id) : []),
    enabled: !!user?.id,
  });

  const list = patients ?? [];

  return (
    <div className="container py-8">
      <div className="flex items-center gap-3 mb-6">
        <Users className="h-6 w-6 text-primary" />
        <h1 className="font-heading text-2xl font-bold">Patients</h1>
      </div>

      {isLoading && (
        <div className="rounded-xl border bg-card p-8 shadow-card text-center text-muted-foreground">
          Loading patients…
        </div>
      )}

      {error && (
        <div className="rounded-xl border bg-card p-8 shadow-card text-center text-destructive">
          {(error as Error).message}
        </div>
      )}

      {!isLoading && !error && list.length === 0 && (
        <div className="rounded-xl border bg-card p-8 shadow-card text-center text-muted-foreground">
          No patients found.
        </div>
      )}

      {!isLoading && !error && list.length > 0 && (
        <div className="space-y-4">
          {list.map((p) => {
            const name = [p.first_name, p.last_name].filter(Boolean).join(" ") || p.email;
            return (
              <div
                key={p.patient_id}
                className="rounded-xl border bg-card p-5 shadow-card transition-all hover:shadow-soft flex flex-col sm:flex-row sm:items-center gap-4"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-accent text-primary">
                    <User className="h-6 w-6" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-heading font-bold truncate">{name}</p>
                    <p className="text-sm text-muted-foreground truncate">{p.email}</p>
                    {p.contact && (
                      <p className="text-xs text-muted-foreground mt-0.5">{p.contact}</p>
                    )}
                  </div>
                </div>
                {p.assigned_doctor ? (
                  <div className="flex items-center gap-2 sm:ml-auto rounded-lg bg-primary/5 border border-primary/20 px-3 py-2 w-fit">
                    <Stethoscope className="h-4 w-4 text-primary shrink-0" />
                    <span className="text-sm font-medium">Dr. {p.assigned_doctor.name}</span>
                  </div>
                ) : (
                  <div className="sm:ml-auto text-sm text-muted-foreground w-fit">
                    No doctor assigned
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
