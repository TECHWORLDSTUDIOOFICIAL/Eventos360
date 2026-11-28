-- Vestuario: el catálogo y el inventario se llamaban igual ("Prendas") en el menú.
update public.specialty_modules set label_override = 'Catálogo y precios' where specialty_key = 'attire' and module_key = 'catalog';
