from django.contrib.auth import get_user_model
from rest_framework import serializers
from .models import (
    EmergencyProfile,
    HealthRecord,
    Medication,
    Patient,
    Doctor,
    DoctorVisit,
    EmergencyVisit,
    Operation,
    Referral,
)

User = get_user_model()


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ("id", "email")



class PatientSerializer(serializers.ModelSerializer):
    class Meta:
        model = Patient
        fields = "__all__"
        read_only_fields = ["user"]


class DoctorSerializer(serializers.ModelSerializer):
    class Meta:
        model = Doctor
        fields = "__all__"


class PatientListSerializer(serializers.ModelSerializer):
    patient_id = serializers.SerializerMethodField()
    assigned_doctor = serializers.SerializerMethodField()

    class Meta:
        model = Patient
        fields = ("patient_id", "first_name", "last_name", "email", "contact", "assigned_doctor")

    def get_patient_id(self, obj):
        return str(obj.uuid)

    def get_assigned_doctor(self, obj):
        if not obj.assigned_doctor_id:
            return None
        d = obj.assigned_doctor
        return {"doctor_id": str(d.uuid), "name": f"{d.first_name or ''} {d.last_name or ''}".strip() or d.email}


class HealthRecordSerializer(serializers.ModelSerializer):
    class Meta:
        model = HealthRecord
        fields = "__all__"


class MedicationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Medication
        fields = "__all__"


class EmergencyProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = EmergencyProfile
        fields = "__all__"


class DoctorVisitSerializer(serializers.ModelSerializer):
    class Meta:
        model = DoctorVisit
        fields = "__all__"


class EmergencyVisitSerializer(serializers.ModelSerializer):
    class Meta:
        model = EmergencyVisit
        fields = "__all__"


class OperationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Operation
        fields = "__all__"


class ReferralSerializer(serializers.ModelSerializer):
    class Meta:
        model = Referral
        fields = "__all__"
