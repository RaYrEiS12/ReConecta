insert into public.collection_points(id,name) values
('10000000-0000-4000-8000-000000000001','Ponto A · Escola (fictício)'),
('10000000-0000-4000-8000-000000000002','Ponto B · Comércio (fictício)');
insert into public.electronics(type,description,point_id,weight_kg) values
('celular','Celular de demonstração A','10000000-0000-4000-8000-000000000001',0.165),
('acessorio','Lote fictício de cabos','10000000-0000-4000-8000-000000000002',1.370);
update public.electronics set status='triagem' where description='Lote fictício de cabos';
update public.electronics set status='reciclagem' where description='Lote fictício de cabos';
