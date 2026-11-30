-- Publiciste, film VIDÉO (30/11) : le seau privé accepte les plans filmés.
-- Un plan Veo 1080p de 8 s pèse jusqu'à ~30 Mo (19,7 Mo mesurés pour 6 s) :
-- 50 Mo par fichier, le plafond de l'offre gratuite de Supabase.
-- À passer AVANT le déploiement du film vidéo : sans elle, un plan filmé
-- (et payé) ne peut pas être rangé.
update storage.buckets
   set file_size_limit = 52428800,
       allowed_mime_types = array[
         'image/png','image/jpeg','image/webp',
         'audio/mpeg','audio/mp3','audio/mp4','audio/x-m4a','audio/aac',
         'audio/wav','audio/x-wav','audio/wave','audio/webm','audio/ogg',
         'video/mp4'
       ]
 where id = 'publiciste';
