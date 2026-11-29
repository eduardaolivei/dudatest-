# Our Money — guia para ter o seu próprio app (15 minutos)

Você vai ter **a sua própria cópia** do app: o link é seu e os dados ficam num banco de dados
**seu** (Supabase). Ninguém mais — nem quem te mandou este guia — consegue ver as suas finanças.

Precisa de: uma conta grátis no **GitHub**, na **Vercel** e no **Supabase** (dá para entrar nas duas
últimas usando o GitHub). Não precisa instalar nada no computador.

---

## 1. Criar a sua cópia do app (Vercel)
1. Clique no botão **Deploy** abaixo e entre com o seu GitHub:

   [![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Feduardaolivei%2Fdudatest-&project-name=our-money&repository-name=our-money)

2. A Vercel pede um nome para o repositório (pode deixar **our-money**) → **Create**.
3. Espere ~1 minuto. Pronto: o app está no ar com um link tipo `our-money-xxxx.vercel.app`.

## 2. Criar o seu banco de dados (Supabase)
1. No painel da Vercel, abra o projeto → aba **Storage** (ou **Integrations**) → **Supabase** → **Add / Create**.
2. Escolha a região **Sydney** e confirme. A Vercel cria o banco **e já conecta ao app**.
3. Vá em **Deployments** → no primeiro da lista **⋯ → Redeploy** (para o app enxergar o banco).

> Alternativa: criar o projeto direto em supabase.com e adicionar na Vercel (Settings → Environment
> Variables) `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` com o Project URL e a chave *publishable/anon*.

## 3. Preparar o banco (1 vez)
1. Abra o seu link do app → **Settings → Cloud sync**.
2. Crie a sua conta (**New account**) com e-mail e senha.
3. Toque em **Create**. Como o banco ainda está vazio, o app mostra **"One-time database setup"**:
   toque em **Copy setup script** → **Open SQL Editor** → cole → **Run**.
4. Volte ao app e toque em **Create** de novo. Vai aparecer **"All changes saved to the cloud"** e um **código de convite**.

## 4. Desligar a confirmação de e-mail (recomendado)
No Supabase: **Authentication → Sign In / Providers → User Signups → Confirm email: desligado → Save**.

## 5. Convidar o parceiro (se usarem a dois)
No celular dele: abrir o link → **Settings → Cloud sync → New account** (com o e-mail dele) →
colar o **código de convite** → **Join**. Atenção: **Join**, não Create.

## 6. Fechar a porta
Com todas as contas criadas, no Supabase: **Authentication → Sign In / Providers →
desligue "Allow new users to sign up" → Save**. Assim ninguém mais cria conta no seu app.

## 7. Instalar no celular
- **iPhone:** Safari → abrir o link → Compartilhar → **Adicionar à Tela de Início**.
- **Mac:** Safari → Arquivo → **Adicionar ao Dock** (ou Chrome → ícone de instalar na barra de endereço).
- Abra pelo ícone e entre com o e-mail e senha (o app instalado tem login separado do navegador).

---

## Só tem uma empresa (sem a parte da casa)?
Na tela de boas-vindas toque em **"Use it for a business only"**. O app mostra só o módulo
**Business**: receitas, custos operacionais, lucro, GST/BAS por trimestre e reserva para impostos.
Em **Business → Setup** informe se é **sole trader** ou **Pty Ltd**, se é **registrado no GST**
e a % para separar de imposto (combine com o seu contador).

## Backups
- O Supabase guarda **uma cópia por dia (últimos 30 dias)**: Settings → Cloud sync → *Automatic daily backups*.
- De vez em quando: Settings → **Download backup** e guarde no iCloud/Google Drive.

## Atualizações
A sua cópia não muda sozinha. Quando houver novidades: no **GitHub**, abra o seu repositório
`our-money` → **Sync fork / Update branch**. A Vercel publica a versão nova em ~2 minutos.

## Privacidade
O app não pede senhas de banco, números de cartão nem BSB/conta. Os dados ficam só no **seu**
Supabase. Isto não é aconselhamento financeiro ou fiscal — confirme impostos e GST com o seu contador.
