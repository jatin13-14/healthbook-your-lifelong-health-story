from django.contrib import admin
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

admin.site.register(EmergencyProfile)
admin.site.register(HealthRecord)
admin.site.register(Medication)
admin.site.register(Patient)
admin.site.register(Doctor)
admin.site.register(DoctorVisit)
admin.site.register(EmergencyVisit)
admin.site.register(Operation)
admin.site.register(Referral)
