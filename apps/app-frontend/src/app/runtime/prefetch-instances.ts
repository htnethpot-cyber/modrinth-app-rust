import type { QueryClient } from '@tanstack/vue-query'

import {
	instanceContentQueryOptions,
	instanceDetailQueryOptions,
	instanceListQueryOptions,
} from '@/features/instances/queries'

const WARM_START_DELAY_MS = 1200
const WARM_INSTANCE_COUNT = 2
const HOVER_DELAY_MS = 60
const INSTANCE_LINK_SELECTOR = 'a[href^="/instance/"]'

function instanceIdFromHref(href: string | null) {
	const segment = href?.split(/[?#]/)[0].split('/')[2]
	if (!segment) return null
	try {
		return decodeURIComponent(segment)
	} catch {
		return null
	}
}

/**
 * Loads an instance's details and content when the pointer rests on a link to it,
 * so the route guard finds them cached when the link is clicked.
 */
export function setupInstanceHoverPrefetch(queryClient: QueryClient) {
	let timer: ReturnType<typeof setTimeout> | undefined
	let pendingId: string | null = null

	function cancel() {
		clearTimeout(timer)
		timer = undefined
		pendingId = null
	}

	document.addEventListener(
		'pointerover',
		(event) => {
			const link = (event.target as Element | null)?.closest?.(INSTANCE_LINK_SELECTOR)
			const id = instanceIdFromHref(link?.getAttribute('href') ?? null)
			if (!id || id === pendingId) return
			cancel()
			pendingId = id
			timer = setTimeout(() => {
				void queryClient.prefetchQuery(instanceDetailQueryOptions(id))
				void queryClient.prefetchQuery(instanceContentQueryOptions(id))
			}, HOVER_DELAY_MS)
		},
		{ passive: true },
	)
	document.addEventListener(
		'pointerout',
		(event) => {
			const link = (event.target as Element | null)?.closest?.(INSTANCE_LINK_SELECTOR)
			if (link) cancel()
		},
		{ passive: true },
	)
}

function whenIdle(run: () => void) {
	if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 2000 })
	else setTimeout(run, 0)
}

/**
 * Right after a cold start, loads the instance page code and the data of the most
 * recently played instances in idle time, so the first instance opened does not
 * wait for its chunks to load and its data to be read.
 */
export function warmInstanceNavigation(queryClient: QueryClient) {
	setTimeout(() => {
		whenIdle(() => {
			void import('@/pages/instance/layout.vue')
			void import('@/features/instances/pages/ContentPage.vue')
		})
		void (async () => {
			const instances = await queryClient.ensureQueryData(instanceListQueryOptions())
			const recent = [...instances]
				.sort((a, b) => lastPlayedMs(b) - lastPlayedMs(a))
				.slice(0, WARM_INSTANCE_COUNT)
			for (const instance of recent) {
				await new Promise<void>((resolve) => whenIdle(resolve))
				await queryClient.prefetchQuery(instanceDetailQueryOptions(instance.id))
				await queryClient.prefetchQuery(instanceContentQueryOptions(instance.id))
			}
		})().catch(() => {})
	}, WARM_START_DELAY_MS)
}

function lastPlayedMs(instance: { last_played?: Date | string | null }) {
	return instance.last_played ? new Date(instance.last_played).getTime() || 0 : 0
}
