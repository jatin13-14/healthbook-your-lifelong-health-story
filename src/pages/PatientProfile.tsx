import { useAuth } from "@/hooks/useAuth";
import { User } from "lucide-react";
import { useState, useRef } from "react";
import { Input } from "@/components/ui/input";

// ✅ Strong Type Definition
type PatientForm = {
  full_name: string;
  email: string;
  dob: string;
  gender: string;
  contact: string;
  patient_id: string;
  chronic_diseases: string;
  past_illnesses: string;
  surgeries: string;
  allergies: string;
  medications: string;
  diagnoses: string;
  vaccinations: string;
  procedures: string;
  dnr: boolean;
  critical_alerts: string;
  insurance_provider: string;
  insurance_policy: string;
};

export default function PatientProfile() {
  const { user } = useAuth();

  const [isEditing, setIsEditing] = useState(false);
  const [loading, setLoading] = useState(false);

  const reportRef = useRef<HTMLInputElement | null>(null);
  const insuranceRef = useRef<HTMLInputElement | null>(null);

  const [form, setForm] = useState<PatientForm>({
    full_name: user?.user_metadata?.full_name || "",
    email: user?.email || "",
    dob: "",
    gender: "",
    contact: "",
    patient_id: "",
    chronic_diseases: "",
    past_illnesses: "",
    surgeries: "",
    allergies: "",
    medications: "",
    diagnoses: "",
    vaccinations: "",
    procedures: "",
    dnr: false,
    critical_alerts: "",
    insurance_provider: "",
    insurance_policy: "",
  });

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value, type, checked } = e.target;

    setForm((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));
  };

  const handleSave = async () => {
    try {
      setLoading(true);

      const formData = new FormData();

      // ✅ Safe FormData append
      Object.entries(form).forEach(([key, value]) => {
        formData.append(key, String(value));
      });

      // ✅ Reports upload
      if (reportRef.current?.files) {
        Array.from(reportRef.current.files).forEach((file) => {
          formData.append("reports", file);
        });
      }

      // ✅ Insurance doc upload
      if (insuranceRef.current?.files?.[0]) {
        formData.append("insurance_doc", insuranceRef.current.files[0]);
      }

      const response = await fetch("/update-profile", {
        method: "POST",
        body: formData,
      });

      if (!response.ok) throw new Error("Update failed");

      const data = await response.json();
      console.log("Updated:", data);

      setIsEditing(false);
    } catch (err) {
      console.error(err);
      alert("Failed to update profile");
    } finally {
      setLoading(false);
    }
  };

  const Section = ({
    title,
    children,
  }: {
    title: string;
    children: React.ReactNode;
  }) => (
    <div className="border rounded-xl p-4 bg-muted/20 space-y-4">
      <h2 className="font-semibold text-lg">{title}</h2>
      {children}
    </div>
  );

  const Field = ({
    label,
    ...props
  }: {
    label: string;
  } & React.ComponentProps<typeof Input>) => (
    <div className="space-y-1">
      <label className="text-xs text-muted-foreground">{label}</label>
      <Input {...props} />
    </div>
  );

  return (
    <div className="container py-8 max-w-4xl">

      {/* Header */}
      <div className="flex justify-between items-center mb-6">
        <div className="flex items-center gap-3">
          <User className="h-6 w-6 text-primary" />
          <h1 className="text-2xl font-bold">My Profile</h1>
        </div>

        {!isEditing && (
          <button
            onClick={() => setIsEditing(true)}
            className="bg-primary text-white px-4 py-2 rounded-lg"
          >
            Edit Profile
          </button>
        )}
      </div>

      {/* VIEW MODE */}
      {!isEditing && (
        <div className="border rounded-xl p-6 bg-card shadow space-y-2">
          <p><b>Name:</b> {form.full_name || "Not set"}</p>
          <p><b>Email:</b> {form.email}</p>
        </div>
      )}

      {/* EDIT MODE */}
      {isEditing && (
        <div className="space-y-6">

          <Section title="Basic Info">
            <div className="grid grid-cols-2 gap-4">
              <Field label="Full Name" name="full_name" value={form.full_name} onChange={handleChange} />
              <Field label="DOB" type="date" name="dob" value={form.dob} onChange={handleChange} />
              <Field label="Gender" name="gender" value={form.gender} onChange={handleChange} />
              <Field label="Contact" name="contact" value={form.contact} onChange={handleChange} />
              <Field label="Patient ID" name="patient_id" value={form.patient_id} onChange={handleChange} />
            </div>
          </Section>

          <Section title="Medical History">
            <Field label="Chronic Diseases" name="chronic_diseases" onChange={handleChange} />
            <Field label="Past Illnesses" name="past_illnesses" onChange={handleChange} />
            <Field label="Surgeries" name="surgeries" onChange={handleChange} />
          </Section>

          <Section title="Allergies">
            <Field label="Allergies" name="allergies" onChange={handleChange} />
          </Section>

          <Section title="Medications">
            <Field label="Medications" name="medications" onChange={handleChange} />
          </Section>

          <Section title="Diagnoses">
            <Field label="Diagnoses" name="diagnoses" onChange={handleChange} />
          </Section>

          <Section title="Test Reports">
            <Input ref={reportRef} type="file" multiple accept=".pdf,image/*" />
          </Section>

          <Section title="Vaccinations">
            <Field label="Vaccinations" name="vaccinations" onChange={handleChange} />
          </Section>

          <Section title="Procedures">
            <Field label="Procedures" name="procedures" onChange={handleChange} />
          </Section>

          <Section title="Emergency">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                name="dnr"
                checked={form.dnr}
                onChange={handleChange}
              />
              DNR
            </label>
            <Field label="Critical Alerts" name="critical_alerts" onChange={handleChange} />
          </Section>

          <Section title="Insurance">
            <Field label="Provider" name="insurance_provider" onChange={handleChange} />
            <Field label="Policy Number" name="insurance_policy" onChange={handleChange} />
            <Input ref={insuranceRef} type="file" accept=".pdf,image/*" />
          </Section>

          <div className="flex gap-4">
            <button
              onClick={handleSave}
              disabled={loading}
              className="bg-primary text-white px-6 py-2 rounded-lg"
            >
              {loading ? "Saving..." : "Save"}
            </button>

            <button
              onClick={() => setIsEditing(false)}
              className="border px-6 py-2 rounded-lg"
            >
              Cancel
            </button>
          </div>

        </div>
      )}
    </div>
  );
}