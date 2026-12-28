"""
URL configuration for config project.
"""
from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import path, include, re_path
from django.http import HttpResponseNotFound

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", include("api.urls")),
    # Never serve legacy patient reports via the debug static media route.
    re_path(r"^media/health_records/.*$", lambda request: HttpResponseNotFound()),
]

if settings.DEBUG and settings.MEDIA_ROOT:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
