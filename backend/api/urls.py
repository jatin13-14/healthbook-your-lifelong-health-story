from django.urls import path
from . import views, report_views

urlpatterns = [
    path("auth/login/", views.login_user),
    path("auth/me/", views.auth_me),
    path("auth/register/", views.auth_register),
    path("auth/otp/request/", views.otp_request),
    path("auth/otp/verify/", views.otp_verify),
    path("create-patient-account/", views.create_patient_account),
    path("health-records/", views.HealthRecordListCreate.as_view()),
    path("health-records/upload/", views.health_record_upload),
    path("health-records/<uuid:pk>/", views.HealthRecordDetail.as_view()),
    path("health-records/<uuid:pk>/original/", report_views.original),
    path("health-records/<uuid:pk>/scan/", report_views.metadata),
    path("health-records/<uuid:pk>/scan/pages/<int:page>/image/", report_views.page_image),
    path("health-records/<uuid:pk>/scan/pages/<int:page>/", report_views.scan_page),
    path("health-records/<uuid:pk>/scan/translation/", report_views.translation),
    path("health-records/<uuid:pk>/scan/question/", report_views.question),
    path("health-records/<uuid:pk>/scan/understanding/", report_views.understanding),
    path("health-records/<uuid:pk>/scan/answer/", report_views.answer_report),
    path("medications/", views.MedicationListCreate.as_view()),
    path("medications/<uuid:pk>/", views.MedicationDetail.as_view()),
    path("emergency-profiles/", views.emergency_profile_create),
    path("emergency-profiles/<str:user_id>/", views.EmergencyProfileByUser.as_view()),
    path("patients/", views.patients_list),
    path(
        "patient-profile/",
        views.patient_profile,
        name="patient_profile",
    ),]
