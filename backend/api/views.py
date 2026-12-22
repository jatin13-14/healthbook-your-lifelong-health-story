import uuid
from pathlib import Path
from django.conf import settings
from django.contrib.auth import get_user_model, authenticate, logout
from django.core.files.storage import default_storage
from rest_framework import status
from rest_framework.authtoken.models import Token
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import EmergencyProfile, HealthRecord, Medication, Patient, Doctor, Role
from .serializers import (
    EmergencyProfileSerializer,
    HealthRecordSerializer,
    MedicationSerializer,
    PatientListSerializer,
    PatientSerializer
)

User = get_user_model()


def _user_role(user):
    if getattr(user, "doctor_profile", None):
        return "doctor"
    if user.is_staff or user.is_superuser:
        return "admin"
    role_profile = getattr(user, "role", None)
    if role_profile:
        return role_profile.role
    if getattr(user, "patient_profile", None):
        return "patient"
    return "patient"


def _user_id(user):
    return str(user.pk)


def _full_name(user):
    if getattr(user, "doctor_profile", None):
        p = user.doctor_profile
        return f"{p.first_name or ''} {p.last_name or ''}".strip() or user.email
    if getattr(user, "patient_profile", None):
        p = user.patient_profile
        return f"{p.first_name or ''} {p.last_name or ''}".strip() or user.email
    return user.email


def _resolve_user_id_to_uuid(user_id_str):
    """
    Resolve client user_id (Django User pk like "1" or a UUID string) to the UUID
    used in HealthRecord, Medication, EmergencyProfile (Patient.uuid).
    Returns (uuid.UUID, None) or (None, Response).
    """
    if not user_id_str:
        return None, Response({"detail": "user_id required."}, status=status.HTTP_400_BAD_REQUEST)
    user_id_str = (user_id_str or "").strip()
    # Already a valid UUID (e.g. from Supabase or patient.uuid)
    try:
        return uuid.UUID(user_id_str), None
    except (ValueError, TypeError):
        pass
    # Django User pk (integer as string)
    try:
        pk = int(user_id_str)
    except (ValueError, TypeError):
        return None, Response({"detail": "Invalid user_id."}, status=status.HTTP_400_BAD_REQUEST)
    try:
        user = User.objects.get(pk=pk)
    except User.DoesNotExist:
        return None, Response({"detail": "User not found."}, status=status.HTTP_404_NOT_FOUND)
    patient = getattr(user, "patient_profile", None)
    if not patient:
        return None, Response({"detail": "No patient profile for this user."}, status=status.HTTP_400_BAD_REQUEST)
    return patient.uuid, None


# ---------- Auth (no token required) ----------


@api_view(["POST"])
@permission_classes([AllowAny])
def login_user(request):

    email = request.data.get("email")
    password = request.data.get("password")

    if not email or not password:
        return Response(
            {
                "success": False,
                "message": "Email and password required"
            },
            status=status.HTTP_400_BAD_REQUEST
        )

    user = authenticate(
        request,
        username=email,
        password=password
    )

    if user is None:
        return Response(
            {
                "success": False,
                "message": "Invalid credentials"
            },
            status=status.HTTP_401_UNAUTHORIZED
        )

    token, _ = Token.objects.get_or_create(user=user)

    return Response(
        {
            "token": token.key,
            "user_id": _user_id(user),
            "email": user.email,
            "full_name": _full_name(user),
            "role": _user_role(user),
        },
        status=status.HTTP_200_OK
    )


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def auth_me(request):
    user = request.user
    return Response({
        "user_id": _user_id(user),
        "email": user.email,
        "full_name": _full_name(user),
        "role": _user_role(user),
    })


@api_view(["POST"])
@permission_classes([AllowAny])
def auth_register(request):
    email = (request.data.get("email") or "").strip()
    password = request.data.get("password") or ""
    if not email or not password:
        return Response({"detail": "Email and password required."}, status=status.HTTP_400_BAD_REQUEST)
    if User.objects.filter(email__iexact=email).exists():
        return Response({"detail": "User with this email already exists."}, status=status.HTTP_400_BAD_REQUEST)
    User.objects.create_user(username=email, email=email, password=password)
    return Response({"ok": True})



@api_view(["POST"])
@permission_classes([AllowAny])
def create_patient_account(request):

    try:
        email = (
            request.data.get("email") or ""
        ).strip().lower()

        first_name = (
            request.data.get("first_name") or ""
        ).strip()

        last_name = (
            request.data.get("last_name") or ""
        ).strip()

        contact = (
            request.data.get("contact") or ""
        ).strip()

        password = request.data.get("password")

        # REQUIRED FIELDS
        if not email:
            return Response(
                {
                    "success": False,
                    "message": "Email required."
                },
                status=status.HTTP_400_BAD_REQUEST
            )

        if not password:
            return Response(
                {
                    "success": False,
                    "message": "Password required."
                },
                status=status.HTTP_400_BAD_REQUEST
            )

        # CHECK EXISTING EMAIL
        if User.objects.filter(
            email__iexact=email
        ).exists():

            return Response(
                {
                    "success": False,
                    "message": "User with this email already exists."
                },
                status=status.HTTP_400_BAD_REQUEST
            )

        # CREATE USER
        user = User.objects.create_user(
            username=email,
            email=email,
            password=password,
            first_name=first_name,
            last_name=last_name,
        )

        # CREATE ROLE
        Role.objects.create(
            user=user,
            role="patient"
        )

        # CREATE EMPTY PATIENT PROFILE
        patient = Patient.objects.create(
            user=user,
            email=email,
            first_name=first_name,
            last_name=last_name,
            contact=contact,
            dob="2000-01-01",
            gender="other",
            age="0",
        )

        return Response(
            {
                "success": True,
                "message": "Patient account created successfully",
                "user_id": user.id,
                "patient_id": patient.id,
                "role": "patient",
            },
            status=status.HTTP_201_CREATED
        )

    except Exception as e:

        return Response(
            {
                "success": False,
                "message": str(e),
            },
            status=status.HTTP_400_BAD_REQUEST
        )



@api_view(["POST"])
@permission_classes([AllowAny])
def otp_request(request):
    return Response({"detail": "OTP not implemented."}, status=status.HTTP_501_NOT_IMPLEMENTED)


@api_view(["POST"])
@permission_classes([AllowAny])
def otp_verify(request):
    return Response({"detail": "OTP not implemented."}, status=status.HTTP_501_NOT_IMPLEMENTED)


# ---------- Health records (by user_id query param; token required) ----------


class HealthRecordListCreate(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user_id = request.query_params.get("user_id")
        resolved, err = _resolve_user_id_to_uuid(user_id)
        if err:
            return err
        qs = HealthRecord.objects.filter(user_id=resolved)
        serializer = HealthRecordSerializer(qs, many=True)
        return Response(serializer.data)

    def post(self, request):
        user_id = request.data.get("user_id") or request.query_params.get("user_id")
        resolved, err = _resolve_user_id_to_uuid(user_id)
        if err:
            return err
        data = dict(request.data)
        data["user_id"] = str(resolved)
        serializer = HealthRecordSerializer(data=data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data, status=status.HTTP_201_CREATED)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def health_record_upload(request):
    uploaded_file = request.FILES.get("file")
    if not uploaded_file:
        return Response({"detail": "Choose a document to upload."}, status=status.HTTP_400_BAD_REQUEST)
    if uploaded_file.size > 15 * 1024 * 1024:
        return Response({"detail": "Documents must be 15 MB or smaller."}, status=status.HTTP_400_BAD_REQUEST)
    extension = Path(uploaded_file.name).suffix.lower()
    if extension not in {".pdf", ".jpg", ".jpeg", ".png", ".webp"}:
        return Response({"detail": "Upload a PDF, JPG, PNG, or WEBP file."}, status=status.HTTP_400_BAD_REQUEST)

    stored_name = default_storage.save(f"health_records/{uuid.uuid4().hex}{extension}", uploaded_file)
    return Response({"file_url": default_storage.url(stored_name)}, status=status.HTTP_201_CREATED)


class HealthRecordDetail(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, pk):
        HealthRecord.objects.filter(id=pk).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# ---------- Medications ----------


class MedicationListCreate(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user_id = request.query_params.get("user_id")
        resolved, err = _resolve_user_id_to_uuid(user_id)
        if err:
            return err
        qs = Medication.objects.filter(user_id=resolved)
        return Response(MedicationSerializer(qs, many=True).data)

    def post(self, request):
        user_id = request.data.get("user_id") or request.query_params.get("user_id")
        resolved, err = _resolve_user_id_to_uuid(user_id)
        if err:
            return err
        data = dict(request.data)
        data["user_id"] = str(resolved)
        serializer = MedicationSerializer(data=data)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class MedicationDetail(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, pk):
        try:
            inst = Medication.objects.get(pk=pk)
        except Medication.DoesNotExist:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        serializer = MedicationSerializer(inst, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)

    def delete(self, request, pk):
        Medication.objects.filter(pk=pk).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# ---------- Emergency profiles (by user_id in path) ----------


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def emergency_profile_create(request):
    user_id = request.data.get("user_id")
    resolved, err = _resolve_user_id_to_uuid(user_id)
    if err:
        return err
    data = dict(request.data)
    data["user_id"] = str(resolved)
    serializer = EmergencyProfileSerializer(data=data)
    serializer.is_valid(raise_exception=True)
    serializer.save()
    return Response(serializer.data, status=status.HTTP_201_CREATED)


class EmergencyProfileByUser(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, user_id):
        resolved, err = _resolve_user_id_to_uuid(user_id)
        if err:
            return err
        try:
            obj = EmergencyProfile.objects.get(user_id=resolved)
        except EmergencyProfile.DoesNotExist:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        return Response(EmergencyProfileSerializer(obj).data)

    def patch(self, request, user_id):
        resolved, err = _resolve_user_id_to_uuid(user_id)
        if err:
            return err
        try:
            obj = EmergencyProfile.objects.get(user_id=resolved)
        except EmergencyProfile.DoesNotExist:
            return Response({"detail": "Not found."}, status=status.HTTP_404_NOT_FOUND)
        serializer = EmergencyProfileSerializer(obj, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


# ---------- Patients list (for doctor/admin) ----------


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def patients_list(request):
    user = request.user
    role = _user_role(user)
    if role not in ("doctor", "admin"):
        return Response({"detail": "Forbidden."}, status=status.HTTP_403_FORBIDDEN)
    qs = Patient.objects.all().select_related("assigned_doctor").order_by("-id")
    if role == "doctor":
        doctor = getattr(user, "doctor_profile", None)
        if doctor:
            qs = qs.filter(assigned_doctor=doctor)
        else:
            qs = qs.none()
    return Response(PatientListSerializer(qs, many=True).data)


from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework import status

from .models import (
    Patient,
    Address,
    IdentityProof,
    MedicalHistory,
    Vaccination,
    Insurance,
    CurrentConsultation,
    Disability,
)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def patient_profile(request):
    try:
        user = request.user

        # =========================
        # PATIENT
        # =========================

        patient, created = Patient.objects.get_or_create(
            user=user
        )

        patient.first_name = request.data.get("first_name")
        patient.last_name = request.data.get("last_name")
        patient.email = request.data.get("email")
        patient.dob = request.data.get("dob")
        patient.gender = request.data.get("gender")

        # combine age
        age_years = request.data.get("age_years", "")
        age_months = request.data.get("age_months", "")

        patient.age = f"{age_years} Years {age_months} Months"

        patient.contact = request.data.get("contact")

        if request.FILES.get("profile_pic"):
            patient.profile_pic = request.FILES.get("profile_pic")

        patient.save()

        # =========================
        # ADDRESS
        # =========================

        address, _ = Address.objects.get_or_create(
            patient=patient
        )

        address.area = request.data.get("area")
        address.street = request.data.get("street")
        address.city = request.data.get("city")
        address.state = request.data.get("state")
        address.pincode = request.data.get("pincode")

        address.save()

        # =========================
        # IDENTITY PROOF
        # =========================

        identity, _ = IdentityProof.objects.get_or_create(
            patient=patient
        )

        identity.id_name = request.data.get("id_name")
        identity.id_number = request.data.get("id_number")

        if request.FILES.get("id_photo"):
            identity.id_photo = request.FILES.get("id_photo")

        identity.save()

        # =========================
        # MEDICAL HISTORY
        # =========================

        medical, _ = MedicalHistory.objects.get_or_create(
            patient=patient
        )

        medical.chronic_disease = request.data.get(
            "chronic_disease"
        )

        medical.past_illness = request.data.get(
            "past_illness"
        )

        medical.surgeries = request.data.get(
            "surgeries"
        )

        medical.allergies = request.data.get(
            "allergies"
        )

        medical.diagnosis = request.data.get(
            "diagnosis"
        )

        medical.save()

        # =========================
        # VACCINATION
        # =========================

        vaccine_name = request.data.get("vaccine_name")
        vaccine_file = request.FILES.get("vaccine_file")

        if vaccine_name or vaccine_file:
            Vaccination.objects.create(
                patient=patient,
                name=vaccine_name,
                vaccine_file=vaccine_file,
            )

        # =========================
        # INSURANCE
        # =========================

        insurance, _ = Insurance.objects.get_or_create(
            patient=patient
        )

        insurance.insurance = request.data.get(
            "insurance"
        )

        insurance.provider = request.data.get(
            "provider"
        )

        insurance.policy_holder_name = request.data.get(
            "policy_holder_name"
        )

        if request.FILES.get("policy_file"):
            insurance.policy_file = request.FILES.get(
                "policy_file"
            )

        insurance.save()

        # =========================
        # CONSULTATION
        # =========================

        consultation, _ = CurrentConsultation.objects.get_or_create(
            patient=patient
        )

        consultation.doctor_name = request.data.get(
            "doctor_name"
        )

        consultation.clinic_name = request.data.get(
            "clinic_name"
        )

        consultation.location = request.data.get(
            "location"
        )

        consultation.save()

        # =========================
        # DISABILITY
        # =========================

        disability, _ = Disability.objects.get_or_create(
            patient=patient
        )

        disability.disabled = request.data.get(
            "disabled"
        )

        disability.specify = request.data.get(
            "disability_specify"
        )

        disability.save()

        return Response(
            {
                "success": True,
                "message": "Patient profile updated successfully",
            },
            status=status.HTTP_200_OK,
        )

    except Exception as e:
        return Response(
            {
                "success": False,
                "message": str(e),
            },
            status=status.HTTP_400_BAD_REQUEST,
        )

@api_view(["GET"])
def current_user(request):

    if not request.user.is_authenticated:
        return Response(
            {
                "authenticated": False
            },
            status=401
        )

    return Response({
        "authenticated": True,
        "user": {
            "id": request.user.id,
            "email": request.user.email,
            "first_name": request.user.first_name,
            "last_name": request.user.last_name,
        }
    })



@api_view(["POST"])
def logout_user(request):

    logout(request)

    return Response({
        "success": True,
        "message": "Logged out successfully"
    })
