# BarberShop

## Desarrollo local

```powershell
npm install
npm run dev
```

## Proteger el panel administrativo

1. Crea un proyecto en [Supabase](https://supabase.com) y habilita el proveedor **Email** en Authentication.
2. Ejecuta `supabase/schema.sql` en **SQL Editor > New query** para crear las tablas, políticas y funciones de reservas.
3. En **Authentication > Users**, crea el usuario administrador con email y contraseña.
4. Copia `.env.example` como `.env.local` y completa `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` desde **Project Settings > API**.
5. En Supabase, configura la URL de producción y las redirect URLs autorizadas en **Authentication > URL Configuration**.
6. En Vercel, añade las mismas variables de entorno en **Settings > Environment Variables** y vuelve a desplegar.

Al cambiar la lógica de disponibilidad o configuración de reservas, vuelve a ejecutar `supabase/schema.sql` para aplicar las actualizaciones de base de datos.

## Cierre de caja

En un proyecto Supabase existente, ejecuta `supabase/migrations/20261129_cash_closures.sql` en SQL Editor antes de usar **Administración > Caja**. El personal puede registrar o anular gastos en efectivo y guardar cierres diarios, semanales (lunes a domingo) o mensuales.

El ingreso es la suma de las citas con estado `completada` según la fecha de la cita; se consideran cobradas íntegramente en efectivo. El efectivo esperado es el fondo inicial más ingresos menos gastos; la diferencia es el efectivo contado menos el esperado. Cada cierre guarda una fotografía independiente, por lo que un cierre semanal puede incluir movimientos ya incluidos en cierres diarios y los cambios posteriores no modifican cierres anteriores. Se pueden guardar varias fotografías del mismo periodo.

La clave `anon` puede estar en el navegador; no incluyas una `service_role` en Vercel ni en archivos frontend. La seguridad de los datos debe aplicarse con políticas RLS de Supabase cuando se conecte una base de datos.# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and Oxlint's TypeScript related rules in your project.
