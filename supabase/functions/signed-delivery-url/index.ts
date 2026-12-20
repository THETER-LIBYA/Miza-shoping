// ============================================================================
// ZarnixStore — Supabase Edge Function: signed-delivery-url
// Verifies authenticated buyer ownership before issuing a 5-minute signed
// download URL from the private `product-deliverables` Storage bucket.
// ============================================================================

import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceKey) {
    return new Response(JSON.stringify({ error: 'NOT_CONFIGURED' }), { status: 503 });
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    return new Response(JSON.stringify({ error: 'UNAUTHORIZED' }), { status: 401 });
  }

  const supabaseAdmin = createClient(supabaseUrl, serviceKey);
  const { data: userData } = await supabaseAdmin.auth.getUser(authHeader.replace('Bearer ', ''));
  if (!userData.user) {
    return new Response(JSON.stringify({ error: 'UNAUTHORIZED' }), { status: 401 });
  }

  const { order_item_id } = await req.json();
  if (!order_item_id) {
    return new Response(JSON.stringify({ error: 'MISSING_ORDER_ITEM_ID' }), { status: 400 });
  }

  const { data: item, error } = await supabaseAdmin
    .from('order_items')
    .select('id, storage_file_path, delivery_status, orders!inner(user_id)')
    .eq('id', order_item_id)
    .single();

  if (error || !item) {
    return new Response(JSON.stringify({ error: 'ORDER_ITEM_NOT_FOUND' }), { status: 404 });
  }

  const ownerId = (item.orders as unknown as { user_id: string }).user_id;
  if (ownerId !== userData.user.id) {
    return new Response(JSON.stringify({ error: 'FORBIDDEN' }), { status: 403 });
  }

  if (!['ready_for_delivery', 'delivered'].includes(item.delivery_status) || !item.storage_file_path) {
    return new Response(JSON.stringify({ error: 'DELIVERY_NOT_READY' }), { status: 409 });
  }

  const { data: signed, error: signErr } = await supabaseAdmin.storage
    .from('product-deliverables')
    .createSignedUrl(item.storage_file_path, 300);

  if (signErr || !signed?.signedUrl) {
    return new Response(JSON.stringify({ error: 'SIGN_URL_FAILED' }), { status: 500 });
  }

  return new Response(JSON.stringify({ signed_url: signed.signedUrl, expires_in: 300 }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
});
