import { forwardRef } from 'react'
import { cn } from '@/lib/utils'

/** A text area as tall as what is in it, from one line up. */
export const GrowingText = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(function GrowingText({ className, style, ...rest }, ref) {
  return (
    <textarea
      ref={ref}
      rows={1}
      {...rest}
      style={{ ...style, fieldSizing: 'content' } as React.CSSProperties}
      className={cn('min-h-[28px] w-full min-w-0 resize-none rounded border border-input bg-background/60 px-2 py-[5px] font-mono text-xs leading-4 outline-none placeholder:text-muted-foreground/60 focus:ring-1 focus:ring-primary', className)}
    />
  )
})
