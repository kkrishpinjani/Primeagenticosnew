{{/*
Shared naming and connection helpers.

The *Url helpers each resolve in the same order: an explicit external URL wins,
otherwise the in-chart service is addressed. That keeps every dependency
swappable for a managed equivalent without touching a template.
*/}}

{{- define "primeagenticos.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" -}}
{{- end -}}

{{- define "primeagenticos.fullname" -}}
{{- if .Values.fullnameOverride -}}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" -}}
{{- else -}}
{{- printf "%s-%s" .Release.Name (include "primeagenticos.name" .) | trunc 63 | trimSuffix "-" -}}
{{- end -}}
{{- end -}}

{{- define "primeagenticos.labels" -}}
app.kubernetes.io/name: {{ include "primeagenticos.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" }}
{{- end -}}

{{- define "primeagenticos.serviceAccountName" -}}
{{- if .Values.serviceAccount.create -}}
{{- default (include "primeagenticos.fullname" .) .Values.serviceAccount.name -}}
{{- else -}}
{{- default "default" .Values.serviceAccount.name -}}
{{- end -}}
{{- end -}}

{{- define "primeagenticos.secretName" -}}
{{- if .Values.secrets.existingSecret -}}
{{- .Values.secrets.existingSecret -}}
{{- else -}}
{{- printf "%s-secrets" (include "primeagenticos.fullname" .) -}}
{{- end -}}
{{- end -}}

{{/* Fully-qualified image reference, honouring an optional registry. */}}
{{- define "primeagenticos.image" -}}
{{- $registry := .root.Values.image.registry -}}
{{- $tag := default .root.Chart.AppVersion .svc.image.tag -}}
{{- if $registry -}}
{{- printf "%s/%s:%s" $registry .svc.image.repository $tag -}}
{{- else -}}
{{- printf "%s:%s" .svc.image.repository $tag -}}
{{- end -}}
{{- end -}}

{{- define "primeagenticos.databaseUrl" -}}
{{- if .Values.mysql.externalUrl -}}
{{- .Values.mysql.externalUrl -}}
{{- else -}}
{{- printf "mysql+pymysql://%s:$(MYSQL_PASSWORD)@%s-mysql:3306/%s" .Values.mysql.user (include "primeagenticos.fullname" .) .Values.mysql.database -}}
{{- end -}}
{{- end -}}

{{- define "primeagenticos.redisUrl" -}}
{{- if .Values.redis.externalUrl -}}
{{- .Values.redis.externalUrl -}}
{{- else -}}
{{- printf "redis://%s-redis:6379/0" (include "primeagenticos.fullname" .) -}}
{{- end -}}
{{- end -}}

{{- define "primeagenticos.neo4jUri" -}}
{{- if .Values.neo4j.externalUri -}}
{{- .Values.neo4j.externalUri -}}
{{- else -}}
{{- printf "bolt://%s-neo4j:7687" (include "primeagenticos.fullname" .) -}}
{{- end -}}
{{- end -}}

{{- define "primeagenticos.qdrantUrl" -}}
{{- if .Values.qdrant.externalUrl -}}
{{- .Values.qdrant.externalUrl -}}
{{- else -}}
{{- printf "http://%s-qdrant:6333" (include "primeagenticos.fullname" .) -}}
{{- end -}}
{{- end -}}

{{- define "primeagenticos.ollamaUrl" -}}
{{- if .Values.ollama.externalUrl -}}
{{- .Values.ollama.externalUrl -}}
{{- else -}}
{{- printf "http://%s-ollama:11434" (include "primeagenticos.fullname" .) -}}
{{- end -}}
{{- end -}}

{{/*
Environment shared by the API and the workers.

Both run the same image and must agree on every connection string; defining it
once removes the chance of the worker talking to a different database than the
API that queued its task.
*/}}
{{- define "primeagenticos.backendEnv" -}}
- name: MYSQL_PASSWORD
  valueFrom:
    secretKeyRef:
      name: {{ include "primeagenticos.secretName" . }}
      key: mysql-password
- name: DATABASE_URL
  value: {{ include "primeagenticos.databaseUrl" . | quote }}
- name: REDIS_URL
  value: {{ include "primeagenticos.redisUrl" . | quote }}
- name: NEO4J_URI
  value: {{ include "primeagenticos.neo4jUri" . | quote }}
- name: NEO4J_USER
  value: "neo4j"
- name: NEO4J_PASSWORD
  valueFrom:
    secretKeyRef:
      name: {{ include "primeagenticos.secretName" . }}
      key: neo4j-password
- name: QDRANT_URL
  value: {{ include "primeagenticos.qdrantUrl" . | quote }}
- name: OLLAMA_BASE_URL
  value: {{ include "primeagenticos.ollamaUrl" . | quote }}
- name: SECRET_KEY
  valueFrom:
    secretKeyRef:
      name: {{ include "primeagenticos.secretName" . }}
      key: secret-key
- name: METRICS_TOKEN
  valueFrom:
    secretKeyRef:
      name: {{ include "primeagenticos.secretName" . }}
      key: metrics-token
{{- if .Values.observability.otel.enabled }}
- name: OTEL_ENABLED
  value: "true"
- name: OTEL_EXPORTER_OTLP_ENDPOINT
  value: {{ .Values.observability.otel.endpoint | quote }}
- name: OTEL_SERVICE_NAME
  value: {{ include "primeagenticos.fullname" . | quote }}
{{- end }}
{{- range $key, $value := .Values.backend.env }}
- name: {{ $key }}
  value: {{ $value | quote }}
{{- end }}
{{- end -}}
