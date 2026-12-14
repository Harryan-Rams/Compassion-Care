-- Seed a temporary Super Admin account for development.
-- Email: harryanrams2007@gmail.com  Password: Harryan123
DO $$
DECLARE
  _uid uuid;
  _existing uuid;
BEGIN
  SELECT id INTO _existing FROM auth.users WHERE email = 'harryanrams2007@gmail.com';

  IF _existing IS NULL THEN
    _uid := gen_random_uuid();

    INSERT INTO auth.users (
      instance_id, id, aud, role, email, encrypted_password,
      email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
      created_at, updated_at, confirmation_token, email_change,
      email_change_token_new, recovery_token
    ) VALUES (
      '00000000-0000-0000-0000-000000000000',
      _uid, 'authenticated', 'authenticated',
      'harryanrams2007@gmail.com',
      crypt('Harryan123', gen_salt('bf')),
      now(),
      '{"provider":"email","providers":["email"]}'::jsonb,
      '{"full_name":"Super Admin"}'::jsonb,
      now(), now(), '', '', '', ''
    );

    INSERT INTO auth.identities (
      id, user_id, identity_data, provider, provider_id,
      last_sign_in_at, created_at, updated_at
    ) VALUES (
      gen_random_uuid(), _uid,
      jsonb_build_object('sub', _uid::text, 'email', 'harryanrams2007@gmail.com', 'email_verified', true),
      'email', _uid::text, now(), now(), now()
    );
  ELSE
    _uid := _existing;
    -- Reset password to known value for dev
    UPDATE auth.users
       SET encrypted_password = crypt('Harryan123', gen_salt('bf')),
           email_confirmed_at = COALESCE(email_confirmed_at, now()),
           updated_at = now()
     WHERE id = _uid;
  END IF;

  -- Ensure profile row exists (handle_new_user trigger may have created one with beneficiary role)
  INSERT INTO public.profiles (id, full_name, email)
  VALUES (_uid, 'Super Admin', 'harryanrams2007@gmail.com')
  ON CONFLICT (id) DO NOTHING;

  -- Remove any other role assignments and grant super_admin
  DELETE FROM public.user_roles WHERE user_id = _uid;
  INSERT INTO public.user_roles (user_id, role) VALUES (_uid, 'super_admin');
END $$;
