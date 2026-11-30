-- Vestuario: nombres que no se confunden entre alquiler, venta y servicios
update public.specialty_modules set label_override = 'Prendas de alquiler' where specialty_key = 'attire' and module_key = 'inventory';
update public.specialty_modules set label_override = 'Servicios y precios' where specialty_key = 'attire' and module_key = 'catalog';
update public.specialty_modules set label_override = 'Venta de prendas'    where specialty_key = 'attire' and module_key = 'garment_sales';
