import tailwindcssAnimate from "tailwindcss-animate";

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: ["class"],
  content: [
    './src/**/*.{ts,tsx}',
  ],
  prefix: "",
  theme: {
  	container: {
  		center: true,
  		padding: '2rem',
  		screens: {
  			'2xl': '1400px'
  		}
  	},
  	extend: {
  		colors: {
  			border: 'hsl(var(--border))',
  			input: 'hsl(var(--input))',
  			ring: 'hsl(var(--ring))',
  			background: 'hsl(var(--background))',
  			foreground: 'hsl(var(--foreground))',
  			primary: {
  				DEFAULT: 'hsl(var(--primary))',
  				foreground: 'hsl(var(--primary-foreground))'
  			},
  			secondary: {
  				DEFAULT: 'hsl(var(--secondary))',
  				foreground: 'hsl(var(--secondary-foreground))'
  			},
  			destructive: {
  				DEFAULT: 'hsl(var(--destructive))',
  				foreground: 'hsl(var(--destructive-foreground))'
  			},
  			muted: {
  				DEFAULT: 'hsl(var(--muted))',
  				foreground: 'hsl(var(--muted-foreground))'
  			},
  			accent: {
  				DEFAULT: 'hsl(var(--accent))',
  				foreground: 'hsl(var(--accent-foreground))'
  			},
  			popover: {
  				DEFAULT: 'hsl(var(--popover))',
  				foreground: 'hsl(var(--popover-foreground))'
  			},
  			card: {
  				DEFAULT: 'hsl(var(--card))',
  				foreground: 'hsl(var(--card-foreground))'
  			},
  			solid: 'hsl(var(--solid) / <alpha-value>)',
  			trigger: 'hsl(var(--trigger) / <alpha-value>)',
  			success: 'hsl(var(--success) / <alpha-value>)',
  			warning: 'hsl(var(--warning) / <alpha-value>)',
  			sidebar: {
  				DEFAULT: 'hsl(var(--sidebar-background))',
  				foreground: 'hsl(var(--sidebar-foreground))',
  				primary: 'hsl(var(--sidebar-primary))',
  				'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
  				accent: 'hsl(var(--sidebar-accent))',
  				'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
  				border: 'hsl(var(--sidebar-border))',
  				ring: 'hsl(var(--sidebar-ring))'
  			}
  		},
  		// Editor design tokens (see src/index.css): rows 28px / compact 24px, label column 88px, headers 32px / 40px.
  		height: {
  			row: 'var(--row-h)',
  			'row-sm': 'var(--row-h-compact)',
  			control: 'var(--control-h)',
  			'control-sm': 'var(--control-h-compact)',
  			'panel-header': 'var(--panel-header-h)',
  			toolbar: 'var(--toolbar-h)'
  		},
  		minHeight: {
  			row: 'var(--row-h)',
  			control: 'var(--control-h)'
  		},
  		width: {
  			label: 'var(--label-w)',
  			icon: 'var(--icon-size)'
  		},
  		fontSize: {
  			'ed-label': ['11px', '16px'],
  			'ed-body': ['12px', '16px'],
  			'ed-title': ['13px', '20px']
  		},
  		borderRadius: {
  			// a little rounded, everywhere: 5 / 4 / 3 px (plain `rounded` = 3, `rounded-xl` = 7)
  			DEFAULT: 'calc(var(--radius) - 2px)',
  			xl: 'calc(var(--radius) + 2px)',
  			lg: 'var(--radius)',
  			md: 'calc(var(--radius) - 1px)',
  			sm: 'calc(var(--radius) - 2px)'
  		},
  		keyframes: {
  			'accordion-down': {
  				from: {
  					height: '0'
  				},
  				to: {
  					height: 'var(--radix-accordion-content-height)'
  				}
  			},
  			'accordion-up': {
  				from: {
  					height: 'var(--radix-accordion-content-height)'
  				},
  				to: {
  					height: '0'
  				}
  			}
  		},
  		animation: {
  			'accordion-down': 'accordion-down 0.2s ease-out',
  			'accordion-up': 'accordion-up 0.2s ease-out'
  		}
  	}
  },
  plugins: [tailwindcssAnimate],
}
