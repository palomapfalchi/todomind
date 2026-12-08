// Supabase Edge Function — Integração OAuth segura com Google Agenda (ToDoMind v4.0)
// Deploy: supabase functions deploy google-calendar --no-verify-jwt
// Secrets necessários no Supabase:
//   GOOGLE_CLIENT_ID
//   GOOGLE_CLIENT_SECRET
//   (SUPABASE_URL, SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY já vêm configurados automaticamente)

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/userinfo.email',
].join(' ');

interface CalendarConnectionRow {
  user_id: string;
  google_email: string | null;
  access_token: string;
  refresh_token: string | null;
  expires_at: number;
  calendar_id: string;
  updated_at: number;
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

function errorResponse(message: string, action = ''): Response {
  console.error('[google-calendar]', action || 'error', message);
  // Retorna 200 com { error } para o supabase.functions.invoke sempre entregar a mensagem real ao app
  return jsonResponse({ error: message }, 200);
}

function addMinutesToTime(
  dateStr: string,
  timeStr: string,
  minutes: number
): { date: string; time: string } {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, hh, mm, 0));
  dt.setUTCMinutes(dt.getUTCMinutes() + minutes);
  const outY = dt.getUTCFullYear();
  const outM = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const outD = String(dt.getUTCDate()).padStart(2, '0');
  const outH = String(dt.getUTCHours()).padStart(2, '0');
  const outMin = String(dt.getUTCMinutes()).padStart(2, '0');
  return { date: `${outY}-${outM}-${outD}`, time: `${outH}:${outMin}` };
}

function nextDayString(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  const outY = dt.getUTCFullYear();
  const outM = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const outD = String(dt.getUTCDate()).padStart(2, '0');
  return `${outY}-${outM}-${outD}`;
}

function parseIsoDateTime(iso: string): { date: string; time: string } {
  // Ex: "2026-12-07T14:30:00-03:00"
  const match = iso.match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
  if (match) {
    return { date: match[1], time: match[2] };
  }
  const dt = new Date(iso);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  const hh = String(dt.getUTCHours()).padStart(2, '0');
  const mm = String(dt.getUTCMinutes()).padStart(2, '0');
  return { date: `${y}-${m}-${d}`, time: `${hh}:${mm}` };
}

async function getValidAccessToken(
  adminClient: ReturnType<typeof createClient>,
  conn: CalendarConnectionRow,
  clientId: string,
  clientSecret: string
): Promise<string> {
  const now = Date.now();
  if (conn.access_token && conn.expires_at > now + 60_000) {
    return conn.access_token;
  }

  if (!conn.refresh_token) {
    throw new Error(
      'Sessão do Google Agenda expirou. Reconecte sua conta Google.'
    );
  }

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: conn.refresh_token,
      grant_type: 'refresh_token',
    }),
  });

  const tokenData = await tokenRes.json();
  if (!tokenRes.ok || !tokenData.access_token) {
    throw new Error(
      tokenData.error_description ||
      'Não foi possível renovar o token do Google Agenda. Reconecte.'
    );
  }

  const expiresAt = now + Number(tokenData.expires_in ?? 3600) * 1000;
  await adminClient
    .from('google_calendar_connections')
    .update({
      access_token: tokenData.access_token,
      expires_at: expiresAt,
      updated_at: now,
    })
    .eq('user_id', conn.user_id);

  return tokenData.access_token as string;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const supabaseServiceRoleKey =
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const googleClientId = Deno.env.get('GOOGLE_CLIENT_ID') ?? '';
    const googleClientSecret = Deno.env.get('GOOGLE_CLIENT_SECRET') ?? '';

    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader.startsWith('Bearer ')) {
      return errorResponse('Token de autenticação ausente.', 'auth');
    }

    const jwtToken = authHeader.replace(/^Bearer\s+/i, '').trim();
    const adminClient = createClient(supabaseUrl, supabaseServiceRoleKey);
    const {
      data: { user },
      error: authErr,
    } = await adminClient.auth.getUser(jwtToken);

    if (authErr || !user) {
      return errorResponse(
        `Usuário não autenticado: ${authErr?.message ?? 'sessão inválida'}`,
        'auth'
      );
    }

    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? '');

    if (action === 'status') {
      const { data, error: statusErr } = await adminClient
        .from('google_calendar_connections')
        .select('google_email, calendar_id, updated_at')
        .eq('user_id', user.id)
        .maybeSingle();

      if (statusErr) {
        return errorResponse(
          `Erro ao ler google_calendar_connections: ${statusErr.message}`,
          action
        );
      }

      return jsonResponse({
        configured: Boolean(googleClientId && googleClientSecret),
        connected: Boolean(data),
        googleEmail: data?.google_email ?? null,
        calendarId: data?.calendar_id ?? 'primary',
      });
    }

    if (action === 'auth-url') {
      if (!googleClientId || !googleClientSecret) {
        return errorResponse(
          'Configure GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET nos Secrets do Supabase.',
          action
        );
      }

      const redirectUri = String(body.redirectUri ?? '').trim();
      if (!redirectUri) {
        return errorResponse('redirectUri obrigatório.', action);
      }

      const state = `todomind_gcal:${user.id}`;
      const params = new URLSearchParams({
        client_id: googleClientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: GOOGLE_SCOPES,
        access_type: 'offline',
        prompt: 'consent',
        include_granted_scopes: 'true',
        state,
      });

      return jsonResponse({
        url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
      });
    }

    if (action === 'exchange-code') {
      if (!googleClientId || !googleClientSecret) {
        return errorResponse(
          'GOOGLE_CLIENT_ID/SECRET não configurados no servidor.',
          action
        );
      }

      const code = String(body.code ?? '').trim();
      const redirectUri = String(body.redirectUri ?? '').trim();
      if (!code || !redirectUri) {
        return errorResponse('Código OAuth ou redirectUri ausente.', action);
      }

      const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          code,
          client_id: googleClientId,
          client_secret: googleClientSecret,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }),
      });

      const tokenData = await tokenRes.json();
      if (!tokenRes.ok || !tokenData.access_token) {
        return errorResponse(
          tokenData.error_description ||
            tokenData.error ||
            'Falha ao trocar código OAuth com o Google.',
          action
        );
      }

      let googleEmail: string | null = null;
      try {
        const userInfoRes = await fetch(
          'https://www.googleapis.com/oauth2/v2/userinfo',
          {
            headers: { Authorization: `Bearer ${tokenData.access_token}` },
          }
        );
        if (userInfoRes.ok) {
          const info = await userInfoRes.json();
          googleEmail = typeof info.email === 'string' ? info.email : null;
        }
      } catch {
        // segue mesmo sem e-mail
      }

      const { data: prev } = await adminClient
        .from('google_calendar_connections')
        .select('refresh_token')
        .eq('user_id', user.id)
        .maybeSingle();

      const now = Date.now();
      const expiresAt = now + Number(tokenData.expires_in ?? 3600) * 1000;
      const refreshToken =
        tokenData.refresh_token ?? prev?.refresh_token ?? null;

      const { error: upsertErr } = await adminClient
        .from('google_calendar_connections')
        .upsert(
          {
            user_id: user.id,
            google_email: googleEmail,
            access_token: tokenData.access_token,
            refresh_token: refreshToken,
            expires_at: expiresAt,
            calendar_id: 'primary',
            updated_at: now,
          },
          { onConflict: 'user_id' }
        );

      if (upsertErr) {
        return errorResponse(
          `Erro ao salvar conexão Google Agenda: ${upsertErr.message}`,
          action
        );
      }

      return jsonResponse({
        connected: true,
        googleEmail,
        calendarId: 'primary',
      });
    }

    if (action === 'disconnect') {
      await adminClient
        .from('google_calendar_connections')
        .delete()
        .eq('user_id', user.id);
      return jsonResponse({ connected: false });
    }

    // Demais ações exigem conexão ativa com Google Calendar
    const { data: connData, error: connErr } = await adminClient
      .from('google_calendar_connections')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle();

    if (connErr) {
      return errorResponse(
        `Erro ao consultar conexão Google Agenda: ${connErr.message}`,
        action
      );
    }

    if (!connData) {
      return errorResponse('Google Agenda não conectado nesta conta.', action);
    }

    const conn = connData as CalendarConnectionRow;
    const accessToken = await getValidAccessToken(
      adminClient,
      conn,
      googleClientId,
      googleClientSecret
    );
    const calendarId = encodeURIComponent(conn.calendar_id || 'primary');

    if (action === 'list-events') {
      const timeMin =
        typeof body.timeMin === 'string'
          ? body.timeMin
          : new Date().toISOString();
      const timeMax =
        typeof body.timeMax === 'string'
          ? body.timeMax
          : new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();

      const params = new URLSearchParams({
        singleEvents: 'true',
        orderBy: 'startTime',
        timeMin,
        timeMax,
        maxResults: '100',
      });

      const res = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events?${params.toString()}`,
        {
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );

      const data = await res.json();
      if (!res.ok) {
        return errorResponse(
          data.error?.message ||
            'Não foi possível buscar eventos do Google Agenda.',
          action
        );
      }

      const items = Array.isArray(data.items) ? data.items : [];
      const events = items
        .filter((ev: Record<string, unknown>) => ev.status !== 'cancelled')
        .map((ev: Record<string, unknown>) => {
          const start = (ev.start ?? {}) as {
            date?: string;
            dateTime?: string;
          };
          const end = (ev.end ?? {}) as { date?: string; dateTime?: string };
          const allDay = Boolean(start.date && !start.dateTime);
          let startDate = '';
          let startTime: string | null = null;
          let endTime: string | null = null;

          if (allDay && start.date) {
            startDate = start.date;
          } else if (start.dateTime) {
            const parsedStart = parseIsoDateTime(start.dateTime);
            startDate = parsedStart.date;
            startTime = parsedStart.time;
            if (end.dateTime) {
              endTime = parseIsoDateTime(end.dateTime).time;
            }
          }

          const extProps = (ev.extendedProperties ?? {}) as {
            private?: { todomindTaskUuid?: string };
          };

          return {
            id: String(ev.id ?? ''),
            summary: String(ev.summary ?? '(Sem título)'),
            description:
              typeof ev.description === 'string' ? ev.description : '',
            startDate,
            startTime,
            endTime,
            allDay,
            htmlLink:
              typeof ev.htmlLink === 'string' ? ev.htmlLink : undefined,
            status: typeof ev.status === 'string' ? ev.status : 'confirmed',
            todomindTaskUuid: extProps.private?.todomindTaskUuid ?? null,
          };
        });

      return jsonResponse({ events });
    }

    if (action === 'upsert-event') {
      const task = body.task as {
        uuid?: string;
        title?: string;
        description?: string;
        dueDate?: string;
        dueTime?: string | null;
        startDateTime?: string | null;
        endDateTime?: string | null;
        estimatedMinutes?: number | null;
        googleEventId?: string | null;
        timeZone?: string;
      };

      if (!task?.title || !task?.dueDate) {
        return errorResponse(
          'Título e data são obrigatórios para criar evento.',
          action
        );
      }

      const timeZone = task.timeZone || 'America/Sao_Paulo';
      const durationMinutes =
        typeof task.estimatedMinutes === 'number' && task.estimatedMinutes > 0
          ? task.estimatedMinutes
          : 30;

      const eventBody: Record<string, unknown> = {
        summary: task.title,
        description: task.description
          ? `${task.description}\n\nCriado pelo ToDoMind`
          : 'Criado pelo ToDoMind',
        extendedProperties: {
          private: {
            todomindTaskUuid: task.uuid ?? '',
          },
        },
      };

      if (task.startDateTime && task.endDateTime) {
        // RFC3339 completo com offset do fuso do usuário (ex: 2026-12-08T15:00:00-03:00)
        eventBody.start = {
          dateTime: task.startDateTime,
          timeZone,
        };
        eventBody.end = {
          dateTime: task.endDateTime,
          timeZone,
        };
      } else if (task.dueTime) {
        const end = addMinutesToTime(
          task.dueDate,
          task.dueTime,
          durationMinutes
        );
        eventBody.start = {
          dateTime: `${task.dueDate}T${task.dueTime}:00-03:00`,
          timeZone,
        };
        eventBody.end = {
          dateTime: `${end.date}T${end.time}:00-03:00`,
          timeZone,
        };
      } else {
        eventBody.start = { date: task.dueDate };
        eventBody.end = { date: nextDayString(task.dueDate) };
      }

      let res: Response;
      if (task.googleEventId) {
        res = await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events/${encodeURIComponent(task.googleEventId)}`,
          {
            method: 'PATCH',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(eventBody),
          }
        );

        // Se o evento foi excluído manualmente no Google Agenda, recria
        if (res.status === 404 || res.status === 410) {
          res = await fetch(
            `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify(eventBody),
            }
          );
        }
      } else {
        res = await fetch(
          `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${accessToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(eventBody),
          }
        );
      }

      const data = await res.json();
      if (!res.ok) {
        return errorResponse(
          data.error?.message || 'Erro ao salvar evento no Google Agenda.',
          action
        );
      }

      return jsonResponse({
        googleEventId: String(data.id ?? ''),
        htmlLink: typeof data.htmlLink === 'string' ? data.htmlLink : undefined,
      });
    }

    if (action === 'delete-event') {
      const googleEventId = String(body.googleEventId ?? '').trim();
      if (!googleEventId) {
        return jsonResponse({ deleted: true });
      }

      const res = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events/${encodeURIComponent(googleEventId)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${accessToken}` },
        }
      );

      if (!res.ok && res.status !== 404 && res.status !== 410) {
        const data = await res.json().catch(() => ({}));
        return errorResponse(
          data.error?.message || 'Erro ao remover evento da agenda.',
          action
        );
      }

      return jsonResponse({ deleted: true });
    }

    return errorResponse(`Ação desconhecida: ${action}`, action);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Erro interno na Edge Function.';
    return errorResponse(message, 'uncaught');
  }
});
