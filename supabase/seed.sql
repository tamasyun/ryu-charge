-- ローカル環境用。利用者のアカウントや本番データは含めない。
INSERT INTO account_private.photo_storage_settings (origin)
VALUES ('http://127.0.0.1:54321')
ON CONFLICT (singleton) DO UPDATE SET origin = EXCLUDED.origin;

INSERT INTO public.buildings (id, name, latitude, longitude)
VALUES ('local-sample-building', '開発用サンプル棟', 26.252, 127.766)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.rooms (id, building_id, name, floor)
VALUES ('local-sample-room', 'local-sample-building', 'サンプル教室', 1)
ON CONFLICT (id) DO NOTHING;
