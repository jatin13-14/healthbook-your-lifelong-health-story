import uuid
from django.db import models
from django.conf import settings
from django.contrib.auth.models import User


def default_list():
    return list()


# =========================
# ROLE MODEL
# =========================

class Role(models.Model):
    ROLE_CHOICES = (
        ("patient", "Patient"),
        ("doctor", "Doctor"),
        ("admin", "Admin"),
    )

    user = models.OneToOneField(
        User,
        on_delete=models.CASCADE,
        related_name="role"
    )

    role = models.CharField(
        max_length=20,
        choices=ROLE_CHOICES
    )

    def __str__(self):
        return f"{self.user.username} - {self.role}"



class EmergencyProfile(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user_id = models.UUIDField(db_index=True, unique=True)
    blood_group = models.CharField(max_length=20, blank=True, null=True)
    allergies = models.JSONField(default=default_list)
    chronic_conditions = models.JSONField(default=default_list)
    emergency_contact_name = models.CharField(max_length=255, blank=True, null=True)
    emergency_contact_phone = models.CharField(max_length=50, blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)


class HealthRecord(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user_id = models.UUIDField(db_index=True)
    type = models.CharField(max_length=100)
    title = models.CharField(max_length=255)
    description = models.TextField(blank=True, null=True)
    record_date = models.DateField()
    file_url = models.CharField(max_length=500, blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-record_date", "-created_at"]


class Medication(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user_id = models.UUIDField(db_index=True)
    name = models.CharField(max_length=255)
    prescriber = models.CharField(max_length=255, blank=True, null=True)
    frequency = models.CharField(max_length=255, blank=True, null=True)
    purpose = models.CharField(max_length=255, blank=True, null=True)
    start_date = models.DateField(blank=True, null=True)
    end_date = models.DateField(blank=True, null=True)
    status = models.CharField(max_length=50, default="active")
    refills_left = models.IntegerField(blank=True, null=True)
    outcome = models.CharField(
        max_length=20,
        blank=True,
        null=True,
        choices=[
            ("improvement", "Improvement"),
            ("no_improvement", "No Improvement"),
        ],
    )
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]



# =========================
# PATIENT PROFILE
# =========================

class Patient(models.Model):
    GENDER_CHOICES = (
        ("male", "Male"),
        ("female", "Female"),
        ("other", "Other"),
    )

    user = models.OneToOneField(
        User,
        on_delete=models.CASCADE,
        related_name="patient_profile"
    )

    profile_pic = models.ImageField(
        upload_to="profile_pics/",
        blank=True,
        null=True
    )

    first_name = models.CharField(max_length=100)

    last_name = models.CharField(max_length=100)

    email = models.EmailField(blank=True, null=True)

    dob = models.DateField()

    gender = models.CharField(
        max_length=20,
        choices=GENDER_CHOICES
    )

    age = models.CharField(max_length=50)

    contact = models.CharField(max_length=10)

    assigned_doctor = models.ForeignKey(
        "Doctor",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="patients",
    )

    created_at = models.DateTimeField(auto_now_add=True)

    updated_at = models.DateTimeField(auto_now=True)

    @property
    def uuid(self):
        """Stable UUID used by health data tables that store UUID user IDs."""
        return uuid.uuid5(uuid.NAMESPACE_URL, f"healthbook:patient:{self.pk}")

    def __str__(self):
        return f"{self.first_name} {self.last_name}"


# =========================
# ADDRESS
# =========================

class Address(models.Model):
    patient = models.OneToOneField(
        Patient,
        on_delete=models.CASCADE,
        related_name="address"
    )

    area = models.CharField(max_length=255)

    street = models.CharField(max_length=255)

    city = models.CharField(max_length=100)

    state = models.CharField(max_length=100)

    pincode = models.CharField(max_length=10)

    def __str__(self):
        return self.city


# =========================
# IDENTITY PROOF
# =========================

class IdentityProof(models.Model):
    ID_CHOICES = (
        ("aadhar", "Aadhar Card"),
        ("pan", "PAN Card"),
        ("passport", "Passport"),
        ("driving_license", "Driving License"),
    )

    patient = models.OneToOneField(
        Patient,
        on_delete=models.CASCADE,
        related_name="identity_proof"
    )

    id_name = models.CharField(
        max_length=50,
        choices=ID_CHOICES
    )

    id_number = models.CharField(max_length=100)

    id_photo = models.ImageField(
        upload_to="identity_proofs/"
    )

    def __str__(self):
        return self.id_number


# =========================
# MEDICAL HISTORY
# =========================

class MedicalHistory(models.Model):
    patient = models.OneToOneField(
        Patient,
        on_delete=models.CASCADE,
        related_name="medical_history"
    )

    chronic_disease = models.TextField(
        blank=True,
        null=True
    )

    past_illness = models.TextField(
        blank=True,
        null=True
    )

    surgeries = models.TextField(
        blank=True,
        null=True
    )

    allergies = models.TextField(
        blank=True,
        null=True
    )

    diagnosis = models.TextField(
        blank=True,
        null=True
    )

    def __str__(self):
        return f"Medical History - {self.patient}"


# =========================
# VACCINATION
# =========================

class Vaccination(models.Model):
    patient = models.ForeignKey(
        Patient,
        on_delete=models.CASCADE,
        related_name="vaccinations"
    )

    name = models.CharField(
        max_length=255,
        blank=True,
        null=True
    )

    vaccine_file = models.FileField(
        upload_to="vaccinations/",
        blank=True,
        null=True
    )

    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name or "Vaccination"


# =========================
# INSURANCE
# =========================

class Insurance(models.Model):
    YES_NO = (
        ("yes", "Yes"),
        ("no", "No"),
    )

    patient = models.OneToOneField(
        Patient,
        on_delete=models.CASCADE,
        related_name="insurance"
    )

    insurance = models.CharField(
        max_length=10,
        choices=YES_NO,
        blank=True,
        null=True
    )

    provider = models.CharField(
        max_length=255,
        blank=True,
        null=True
    )

    policy_holder_name = models.CharField(
        max_length=255,
        blank=True,
        null=True
    )

    policy_file = models.FileField(
        upload_to="insurance/",
        blank=True,
        null=True
    )

    def __str__(self):
        return self.provider or "Insurance"


# =========================
# CURRENT CONSULTATION
# =========================

class CurrentConsultation(models.Model):
    patient = models.OneToOneField(
        Patient,
        on_delete=models.CASCADE,
        related_name="consultation"
    )

    doctor_name = models.CharField(
        max_length=255,
        blank=True,
        null=True
    )

    clinic_name = models.CharField(
        max_length=255,
        blank=True,
        null=True
    )

    location = models.CharField(
        max_length=255,
        blank=True,
        null=True
    )

    def __str__(self):
        return self.doctor_name or "Consultation"


# =========================
# DISABILITY
# =========================

class Disability(models.Model):
    YES_NO = (
        ("yes", "Yes"),
        ("no", "No"),
    )

    patient = models.OneToOneField(
        Patient,
        on_delete=models.CASCADE,
        related_name="disability"
    )

    disabled = models.CharField(
        max_length=10,
        choices=YES_NO,
        blank=True,
        null=True
    )

    specify = models.TextField(
        blank=True,
        null=True
    )

    def __str__(self):
        return self.disabled or "Disability"

class Doctor(models.Model):
    id = models.BigAutoField(primary_key=True, auto_created=True, verbose_name="ID", serialize=False)
    uuid = models.UUIDField(db_index=True, default=uuid.uuid4, editable=False, unique=True)
    first_name = models.CharField(max_length=150, blank=True)
    last_name = models.CharField(max_length=150, blank=True)
    email = models.EmailField()
    contact = models.CharField(max_length=100, blank=True)
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="doctor_profile",
    )
    aadhar_number = models.CharField(max_length=20, blank=True, null=True)
    clinic_address = models.TextField(blank=True, null=True)
    consultation_fee = models.DecimalField(max_digits=12, decimal_places=2, blank=True, null=True)
    medical_council_name = models.CharField(max_length=255, blank=True, null=True)
    medical_registration_number = models.CharField(max_length=100, blank=True, null=True)
    profile_image = models.ImageField(upload_to="doctor_profile_images/", blank=True, null=True)
    qualification = models.CharField(max_length=255, blank=True, null=True)
    residential_address = models.TextField(blank=True, null=True)
    specialization = models.CharField(max_length=255, blank=True, null=True)


class DoctorVisit(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user_id = models.UUIDField(db_index=True)
    visit_date = models.DateField()
    fees = models.DecimalField(max_digits=10, decimal_places=2, blank=True, null=True)
    notes = models.TextField(blank=True, null=True)
    diagnosis_text = models.TextField(blank=True, null=True)
    admitted = models.BooleanField(default=False)
    progress_notes = models.TextField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-visit_date", "-created_at"]


class EmergencyVisit(models.Model):
    OUTCOME_CHOICES = [
        ("positive", "Positive outcome"),
        ("negative", "Negative outcome"),
        ("other", "Other"),
    ]
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user_id = models.UUIDField(db_index=True)
    visit_date = models.DateField()
    hospital = models.CharField(max_length=255, blank=True, null=True)
    outcome = models.CharField(max_length=20, choices=OUTCOME_CHOICES, default="other")
    notes = models.TextField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-visit_date", "-created_at"]


class Operation(models.Model):
    OUTCOME_CHOICES = [
        ("success", "Operation Success"),
        ("fail", "Operation Fail"),
    ]
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user_id = models.UUIDField(db_index=True)
    operation_date = models.DateField()
    description = models.CharField(max_length=500)
    outcome = models.CharField(max_length=20, blank=True, null=True, choices=OUTCOME_CHOICES)
    notes = models.TextField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-operation_date", "-created_at"]


class Referral(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    user_id = models.UUIDField(db_index=True)
    referred_to_name = models.CharField(max_length=255)
    specialist = models.CharField(max_length=255, blank=True, null=True)
    address = models.TextField(blank=True, null=True)
    referred_by = models.CharField(max_length=255, blank=True, null=True)
    referral_date = models.DateField()
    notes = models.TextField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-referral_date", "-created_at"]


class ReportScanPage(models.Model):
    """Unverified source evidence; invalidated when original bytes change."""
    record = models.ForeignKey(HealthRecord, on_delete=models.CASCADE, related_name="scan_pages")
    source_sha256 = models.CharField(max_length=64)
    source_language = models.CharField(max_length=32)
    page = models.PositiveIntegerField()
    payload = models.JSONField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["record", "source_sha256", "source_language", "page"],
                                               name="unique_report_scan_page")]


class ReportVisualPage(models.Model):
    """Cached, unverified page-level visual transcription; not clinical image interpretation."""
    scan = models.ForeignKey(ReportScanPage, on_delete=models.CASCADE, related_name="visual_reads")
    model_key = models.CharField(max_length=120)
    payload = models.JSONField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=["scan", "model_key"], name="unique_report_visual_read")]
