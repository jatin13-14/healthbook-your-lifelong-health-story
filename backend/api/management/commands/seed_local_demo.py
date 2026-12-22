from datetime import date

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError

from api.models import Doctor, EmergencyProfile, HealthRecord, Medication, Patient, Role


class Command(BaseCommand):
    help = "Create or refresh the local HealthBook demo accounts and sample patient data."

    def handle(self, *args, **options):
        if not settings.DEBUG:
            raise CommandError("Demo accounts can only be seeded when DEBUG=True.")

        User = get_user_model()
        patient_user = self._user(User, "patient@healthbook.demo", "Avery", "Morgan")
        doctor_user = self._user(User, "doctor@healthbook.demo", "Jordan", "Lee")
        admin_user = self._user(User, "admin@healthbook.demo", "Taylor", "Reed")
        doctor_user.is_staff = False
        doctor_user.save(update_fields=["is_staff"])
        admin_user.is_staff = True
        admin_user.save(update_fields=["is_staff"])

        doctor, _ = Doctor.objects.get_or_create(
            user=doctor_user,
            defaults={"first_name": "Jordan", "last_name": "Lee", "email": doctor_user.email, "specialization": "Primary Care"},
        )
        patient, _ = Patient.objects.get_or_create(
            user=patient_user,
            defaults={
                "first_name": "Avery", "last_name": "Morgan", "email": patient_user.email,
                "contact": "5550100142", "dob": date(1993, 5, 14), "gender": "other", "age": "33",
                "assigned_doctor": doctor,
            },
        )
        if patient.assigned_doctor_id != doctor.id:
            patient.assigned_doctor = doctor
            patient.save(update_fields=["assigned_doctor"])
        Role.objects.update_or_create(user=patient_user, defaults={"role": "patient"})

        user_id = patient.uuid
        records = [
            ("Lab Report", "Annual wellness panel", "Cholesterol and metabolic panel within expected ranges.", date(2026, 12, 10)),
            ("Doctor Visit", "Primary care checkup", "Routine checkup with Dr. Jordan Lee. Blood pressure: 118/76.", date(2026, 11, 18)),
            ("Vaccination", "Seasonal influenza vaccine", "Annual flu vaccine administered.", date(2026, 10, 2)),
            ("Vitals", "Blood pressure follow-up", "Blood pressure 118/76 mmHg. Resting heart rate 68 bpm.", date(2026, 9, 14)),
            ("Prescription", "Vitamin D review", "Continue daily supplement and recheck levels at next visit.", date(2026, 8, 20)),
            ("Lab Report", "Vitamin D test", "Vitamin D level improving; follow-up recommended in three months.", date(2026, 7, 12)),
        ]
        for kind, title, description, record_date in records:
            HealthRecord.objects.get_or_create(
                user_id=user_id,
                title=title,
                defaults={"type": kind, "description": description, "record_date": record_date},
            )

        meds = [
            ("Vitamin D3", "Once daily", "Supplement", date(2026, 8, 20), 2),
            ("Cetirizine", "As needed", "Seasonal allergies", date(2026, 4, 1), 1),
        ]
        for name, frequency, purpose, start_date, refills in meds:
            Medication.objects.get_or_create(
                user_id=user_id,
                name=name,
                defaults={
                    "prescriber": "Dr. Jordan Lee", "frequency": frequency, "purpose": purpose,
                    "start_date": start_date, "status": "active", "refills_left": refills,
                },
            )

        EmergencyProfile.objects.update_or_create(
            user_id=user_id,
            defaults={
                "blood_group": "O+", "allergies": ["Penicillin"], "chronic_conditions": [],
                "emergency_contact_name": "Casey Morgan", "emergency_contact_phone": "+1 555 014 2086",
            },
        )
        self.stdout.write(self.style.SUCCESS("Local demo data is ready."))
        self.stdout.write("patient@healthbook.demo / healthbook123")
        self.stdout.write("doctor@healthbook.demo / healthbook123")
        self.stdout.write("admin@healthbook.demo / healthbook123")

    @staticmethod
    def _user(User, email, first_name, last_name):
        user, _ = User.objects.get_or_create(username=email, defaults={"email": email})
        user.email = email
        user.first_name = first_name
        user.last_name = last_name
        user.set_password("healthbook123")
        user.save()
        return user
