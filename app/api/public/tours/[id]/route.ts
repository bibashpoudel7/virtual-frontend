import { NextRequest, NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

type TourPayload = { tour: unknown; scenes: unknown[]; playTours: unknown[] };

const inflightRequests = new Map<string, Promise<TourPayload | null>>();

async function fetchTourPayloadFromBackend(tourId: string, backendUrl: string): Promise<TourPayload | null> {
  const existing = inflightRequests.get(tourId);
  if (existing) return existing;

  const baseUrl = backendUrl.endsWith('/') ? backendUrl : `${backendUrl}/`;

  const promise = (async () => {
    try {
      // Fire all 3 backend requests simultaneously (backend resolves both slug and UUID)
      const [tourResponse, scenesResponse, playToursResponse] = await Promise.all([
        fetch(`${baseUrl}tours/${tourId}/public`, {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store'
        }),
        fetch(`${baseUrl}tours/${tourId}/scenes/public?limit=500`, {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store'
        }),
        fetch(`${baseUrl}tours/${tourId}/play-tours/public`, {
          method: 'GET',
          headers: { 'Content-Type': 'application/json' },
          cache: 'no-store'
        })
      ]);

      if (!tourResponse.ok) {
        return null;
      }

      const [tour, scenesData, playToursData] = await Promise.all([
        tourResponse.json(),
        scenesResponse.ok ? scenesResponse.json() : Promise.resolve({ datas: [] }),
        playToursResponse.ok ? playToursResponse.json() : Promise.resolve([])
      ]);

      return {
        tour,
        scenes: scenesData?.datas || [],
        playTours: playToursData || []
      };
    } finally {
      inflightRequests.delete(tourId);
    }
  })();

  inflightRequests.set(tourId, promise);
  return promise;
}

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: tourId } = await params;
    const backendUrl = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:5555/api/';

    const payload = await fetchTourPayloadFromBackend(tourId, backendUrl);
    if (!payload) {
      return NextResponse.json(
        { error: 'Tour not found or not available for public viewing' },
        { status: 404 }
      );
    }

    return NextResponse.json(payload, {
      headers: {
        'Cache-Control': 'no-store, max-age=0'
      }
    });
  } catch (error) {
    console.error('Error fetching tour details:', error);
    return NextResponse.json(
      { error: 'Failed to fetch tour details' },
      { status: 500 }
    );
  }
}