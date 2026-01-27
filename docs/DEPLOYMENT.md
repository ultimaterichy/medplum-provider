# Deployment Guide: Nigeria EMR / Medplum Provider

This guide provides comprehensive instructions for deploying the Nigeria EMR system, built on the Medplum Provider platform.

## 1. Prerequisites

Before starting the deployment, ensure your environment meets the following requirements:

- **Node.js**: `^22.18.0` or `>=24.2.0` (LTS recommended)
- **Package Manager**: `npm@10.9.4`
- **Docker & Docker Compose**: (Required for containerized deployment)
- **Medplum Server**: A running Medplum server (self-hosted or [Medplum Cloud](https://app.medplum.com/))
- **SSL Certificate**: Required for production environments (HTTPS)

## 2. Environment Setup

The application uses environment variables for configuration. Copy the example environment file to create your configuration:

```bash
cp .env.example .env
```

### Required Variables

Edit the `.env` file and provide values for the following mandatory variables:

| Variable | Description |
|----------|-------------|
| `VITE_MEDPLUM_BASE_URL` | The base URL of your Medplum server (e.g., `https://api.medplum.com/`) |
| `VITE_MEDPLUM_PROJECT_ID` | Your Medplum Project ID (limits sign-in to this project) |
| `VITE_HOSPITAL_NAME` | Name of the hospital/facility |
| `VITE_HOSPITAL_PHONE` | Contact phone number for the hospital |
| `VITE_HOSPITAL_ADDRESS` | Physical address of the hospital |

### Integration Variables

#### Payments (Credo/Paystack)
```env
VITE_CREDO_PUBLIC_KEY=your_credo_public_key
VITE_CREDO_SECRET_KEY=your_credo_secret_key
# OR
VITE_PAYSTACK_PUBLIC_KEY=your_paystack_public_key
VITE_PAYSTACK_SECRET_KEY=your_paystack_secret_key
```

#### SMS (Termii)
```env
VITE_TERMII_API_KEY=your_termii_api_key
VITE_TERMII_SENDER_ID=HOSPITAL
```

#### DICOM/Imaging (Optional)
```env
VITE_OHIF_VIEWER_URL=https://viewer.ohif.org
VITE_DICOMWEB_URL=your_pacs_dicomweb_endpoint
VITE_USE_EMBEDDED_VIEWER=false
```

## 3. Development Setup

To run the application locally for development:

1.  **Install dependencies**:
    ```bash
    npm install
    ```

2.  **Start development server**:
    ```bash
    npm run dev
    ```

3.  **Access the application**:
    Open [http://localhost:3000](http://localhost:3000) in your browser.

## 4. Production Build

To create an optimized production build:

```bash
npm run build
```

The build assets will be generated in the `dist/` folder. These files are static and can be served by any web server (Nginx, Apache, S3, etc.).

## 5. Docker Deployment

The repository includes a `Dockerfile` and `docker-compose.yml` for containerized deployment.

### Build and Run with Docker Compose

1.  **Prepare Production Environment**:
    Ensure you have a `.env.production` file with your production settings.

2.  **Build and Start**:
    ```bash
    docker-compose up -d --build
    ```

### SSL/TLS Configuration

The `docker-compose.yml` is configured to mount an `ssl` directory. Place your certificates in `./ssl`:
- `cert.pem`
- `key.pem`

Update `nginx.conf` if you need to customize the SSL paths or configuration.

## 6. Static Hosting Options

Since the application is a Single Page Application (SPA), it can be hosted on various static platforms.

### Vercel
1. Install Vercel CLI: `npm install -g vercel`
2. Run `vercel` in the project root.
3. The `vercel.json` file handles the SPA routing automatically.

### AWS S3 + CloudFront
1. Upload the contents of `dist/` to an S3 bucket.
2. Configure S3 for Static Website Hosting.
3. Set up a CloudFront distribution pointing to the S3 bucket.
4. **Important**: Configure CloudFront to redirect 404 errors to `/index.html` with a 200 status code to support SPA routing.

### Nginx (Traditional)
Use the provided `nginx.conf` as a starting point. Ensure `try_files $uri $uri/ /index.html;` is present in your location block to support React Router.

## 7. Medplum Server Setup

To fully utilize the Nigeria EMR system, you must configure your Medplum project with the necessary seed data and policies.

### Loading Seed Data
The `medplum/seeds/` directory contains JSON bundles for:
- `organization.json`: Hospital organization structure.
- `locations.json`: Physical locations (Wards, Clinics, Labs).
- `access-policies.json`: Pre-defined roles (Doctor, Nurse, Receptionist, etc.).
- `medications.json`: Standard medication list.
- `roles.json`: Practitioner roles and specialties.
- `services.json`: Healthcare services provided by the facility.

You can upload these using the Medplum CLI or the "Batch Upload" feature in the Medplum Console.

### Access Policies
Apply the policies in `access-policies.json` to your users to ensure they have the correct permissions for their roles.

### Bot Deployment
The EMR includes several bots for automation (SMS, Payments, PDF generation) located in `src/bots/`.

To deploy these bots:
1.  **Register the Bots**: Create `Bot` resources in your Medplum project for each file in `src/bots/`.
2.  **Deploy Source Code**: Use the [Medplum CLI](https://www.medplum.com/docs/cli) to deploy the bot source code:
    ```bash
    npx medplum bot save src/bots/your-bot.ts
    npx medplum bot deploy your-bot-id
    ```
3.  **Configure Subscriptions**: Many bots (like `welcome-sms.ts`) are triggered by `Subscription` resources. Ensure your subscriptions are correctly configured to point to the respective bots.

Available Bots:
- `appointment-reminder.ts`: Sends SMS reminders for upcoming appointments.
- `welcome-sms.ts`: Sends a welcome message when a new patient is registered.
- `credo-payment.ts`: Handles payment link generation and webhooks.
- `pdf-generator.ts`: Generates receipts, discharge summaries, and lab reports.
- `critical-alerts.ts`: Sends notifications for critical lab results.

## 8. Post-Deployment Checklist

After deployment, verify the following:

- [ ] **Medplum Connection**: Sign in and verify that resources are loading.
- [ ] **Authentication**: Test "Sign in with Google" (if configured).
- [ ] **SMS Notifications**: Trigger an appointment reminder or registration SMS.
- [ ] **Payment Integration**: Perform a test transaction using Credo or Paystack.
- [ ] **DICOM Viewer**: Verify that imaging studies can be opened in the OHIF viewer.
- [ ] **Health Check**: Access `http://your-domain.com/health` to verify Nginx status.

## 9. Troubleshooting

### Common Issues

| Issue | Solution |
|-------|----------|
| **Blank Screen on Load** | Check the browser console for 404s on JS/CSS files. Ensure the `base` path in `vite.config.ts` matches your deployment path. |
| **Login Fails** | Verify `VITE_MEDPLUM_BASE_URL` and `VITE_MEDPLUM_PROJECT_ID`. Ensure your Medplum server allows the EMR domain in its CORS settings. |
| **Routing 404s** | Ensure your web server is configured to redirect all non-file requests to `index.html`. |

### Logs
- **Docker**: `docker logs nigeria-emr`
- **Nginx**: `/var/log/nginx/access.log` and `/var/log/nginx/error.log`

### Health Check
The Nginx configuration includes a health check endpoint at `/health` which returns a 200 OK status.
