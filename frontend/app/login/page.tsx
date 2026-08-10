'use client';

import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Divider,
  FormControlLabel,
  IconButton,
  InputAdornment,
  Link as MuiLink,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import MailOutlineIcon from '@mui/icons-material/MailOutline';
import VisibilityIcon from '@mui/icons-material/VisibilityOutlined';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOffOutlined';
import { zodResolver } from '@hookform/resolvers/zod';
import { AnimatePresence, motion } from 'framer-motion';
import { useSnackbar } from 'notistack';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import AuroraBackdrop from '@/components/login/AuroraBackdrop';
import Logo from '@/components/common/Logo';
import { useAuth } from '@/hooks/useAuth';

const schema = z.object({
  email: z.string().min(1, 'Email is required').email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
  rememberMe: z.boolean(),
});

type FormValues = z.infer<typeof schema>;

const HIGHLIGHTS = [
  'Orchestrate agents, crews and workflows from one control plane',
  'Human-in-the-loop approvals with a full audit trail',
  'Vector, semantic and episodic memory with GraphRAG',
];

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { enqueueSnackbar } = useSnackbar();
  const { login, isAuthenticated, hydrated } = useAuth();

  const [showPassword, setShowPassword] = React.useState(false);
  const [serverError, setServerError] = React.useState<string | null>(null);

  const expired = searchParams.get('expired') === '1';

  const {
    register,
    handleSubmit,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '', rememberMe: true },
  });

  // Already signed in (e.g. back button) — bounce to the dashboard.
  React.useEffect(() => {
    if (hydrated && isAuthenticated) router.replace('/');
  }, [hydrated, isAuthenticated, router]);

  const onSubmit = async (values: FormValues) => {
    setServerError(null);
    try {
      const user = await login(values);
      enqueueSnackbar(`Welcome back, ${user.fullName.split(' ')[0]}`, { variant: 'success' });
      router.replace('/');
    } catch (err) {
      setServerError(err instanceof Error ? err.message : 'Unable to sign in');
    }
  };

  const fillDemo = () => {
    setValue('email', 'admin@primeagentic.ai');
    setValue('password', 'Prime@123');
  };

  return (
    <Stack
      component={motion.form}
      onSubmit={handleSubmit(onSubmit)}
      initial={{ opacity: 0, y: 22 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      spacing={2.5}
      sx={{ width: '100%', maxWidth: 400 }}
    >
      <Box sx={{ display: { md: 'none' }, mb: 1 }}>
        <Logo size={40} />
      </Box>

      <Box>
        <Typography variant="h4">Sign in</Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mt: 0.5 }}>
          Access your PrimeAgenticOS control plane.
        </Typography>
      </Box>

      {/* Keys are required per AnimatePresence child. */}
      <AnimatePresence>
        {expired && !serverError && (
          <Box
            key="expired"
            component={motion.div}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
          >
            <Alert severity="warning">Your session expired. Please sign in again.</Alert>
          </Box>
        )}
        {serverError && (
          <Box
            key="server-error"
            component={motion.div}
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
          >
            <Alert severity="error" onClose={() => setServerError(null)}>
              {serverError}
            </Alert>
          </Box>
        )}
      </AnimatePresence>

      <TextField
        {...register('email')}
        label="Work email"
        type="email"
        autoComplete="email"
        autoFocus
        fullWidth
        size="medium"
        error={Boolean(errors.email)}
        helperText={errors.email?.message}
        slotProps={{
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <MailOutlineIcon sx={{ fontSize: 19, color: 'text.disabled' }} />
              </InputAdornment>
            ),
          },
        }}
      />

      <TextField
        {...register('password')}
        label="Password"
        type={showPassword ? 'text' : 'password'}
        autoComplete="current-password"
        fullWidth
        size="medium"
        error={Boolean(errors.password)}
        helperText={errors.password?.message}
        slotProps={{
          input: {
            startAdornment: (
              <InputAdornment position="start">
                <LockOutlinedIcon sx={{ fontSize: 19, color: 'text.disabled' }} />
              </InputAdornment>
            ),
            endAdornment: (
              <InputAdornment position="end">
                <IconButton
                  onClick={() => setShowPassword((v) => !v)}
                  edge="end"
                  size="small"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? (
                    <VisibilityOffIcon fontSize="small" />
                  ) : (
                    <VisibilityIcon fontSize="small" />
                  )}
                </IconButton>
              </InputAdornment>
            ),
          },
        }}
      />

      <Stack direction="row" alignItems="center" justifyContent="space-between">
        <FormControlLabel
          control={<Checkbox {...register('rememberMe')} defaultChecked size="small" />}
          label={<Typography variant="body2">Remember me</Typography>}
        />
        <MuiLink
          component="button"
          type="button"
          variant="body2"
          underline="hover"
          onClick={() =>
            enqueueSnackbar('Password reset is wired up in the Administration phase', {
              variant: 'info',
            })
          }
        >
          Forgot password?
        </MuiLink>
      </Stack>

      <Button
        type="submit"
        variant="contained"
        size="large"
        fullWidth
        disabled={isSubmitting}
        startIcon={isSubmitting ? <CircularProgress size={17} color="inherit" /> : null}
      >
        {isSubmitting ? 'Signing in…' : 'Sign in'}
      </Button>

      <Divider sx={{ '&::before,&::after': { borderColor: 'divider' } }}>
        <Typography variant="caption" sx={{ color: 'text.disabled' }}>
          DEMO ACCESS
        </Typography>
      </Divider>

      <Box
        sx={{
          p: 1.75,
          borderRadius: 2.5,
          border: 1,
          borderColor: 'divider',
          bgcolor: 'action.hover',
        }}
      >
        <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={1}>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="caption" sx={{ color: 'text.secondary', display: 'block' }}>
              admin@primeagentic.ai
            </Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
              Prime@123
            </Typography>
          </Box>
          <Button size="small" variant="outlined" onClick={fillDemo}>
            Use demo
          </Button>
        </Stack>
      </Box>
    </Stack>
  );
}

export default function LoginPage() {
  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: 'background.default' }}>
      {/* Brand panel */}
      <Box
        sx={{
          display: { xs: 'none', md: 'flex' },
          position: 'relative',
          width: { md: '46%', lg: '52%' },
          flexDirection: 'column',
          justifyContent: 'space-between',
          p: { md: 5, lg: 7 },
          color: '#fff',
          overflow: 'hidden',
        }}
      >
        <AuroraBackdrop />

        <Box sx={{ position: 'relative', zIndex: 1 }}>
          <Stack direction="row" alignItems="center" spacing={1.5}>
            <Logo size={40} showWordmark={false} animated />
            <Typography variant="h6" sx={{ fontWeight: 800, letterSpacing: '-0.03em' }}>
              PrimeAgenticOS
            </Typography>
          </Stack>
        </Box>

        <Box
          component={motion.div}
          initial={{ opacity: 0, y: 26 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
          sx={{ position: 'relative', zIndex: 1, maxWidth: 520 }}
        >
          <Chip
            label="Enterprise Agentic AI"
            size="small"
            sx={{
              mb: 2.5,
              color: '#C7D2FE',
              bgcolor: 'rgba(99,102,241,.22)',
              border: '1px solid rgba(165,180,252,.34)',
            }}
          />
          <Typography
            variant="h2"
            sx={{ fontWeight: 800, lineHeight: 1.12, letterSpacing: '-0.035em' }}
          >
            The operating system for your AI workforce.
          </Typography>
          <Typography
            variant="body1"
            sx={{ mt: 2.5, color: 'rgba(226,232,240,.76)', lineHeight: 1.7 }}
          >
            Build agents, compose crews, orchestrate workflows and govern every decision —
            with the observability and controls an enterprise actually needs.
          </Typography>

          <Stack spacing={1.5} sx={{ mt: 4 }}>
            {HIGHLIGHTS.map((item, i) => (
              <Stack
                key={item}
                component={motion.div}
                initial={{ opacity: 0, x: -14 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.45, delay: 0.4 + i * 0.13 }}
                direction="row"
                spacing={1.5}
                alignItems="flex-start"
              >
                <CheckCircleIcon sx={{ fontSize: 19, color: '#818CF8', mt: '2px' }} />
                <Typography variant="body2" sx={{ color: 'rgba(226,232,240,.9)' }}>
                  {item}
                </Typography>
              </Stack>
            ))}
          </Stack>
        </Box>

        <Stack
          direction="row"
          spacing={3}
          sx={{ position: 'relative', zIndex: 1, color: 'rgba(226,232,240,.5)' }}
        >
          <Typography variant="caption">SOC 2 ready</Typography>
          <Typography variant="caption">Multi-tenant</Typography>
          <Typography variant="caption">Full audit trail</Typography>
        </Stack>
      </Box>

      {/* Form panel */}
      <Box
        sx={{
          flex: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          p: { xs: 3, sm: 5 },
        }}
      >
        <React.Suspense fallback={<CircularProgress />}>
          <LoginForm />
        </React.Suspense>
      </Box>
    </Box>
  );
}
