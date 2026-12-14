// src/redux/slices/reservationSlice.js
import { createApi } from '@reduxjs/toolkit/query/react';
import baseQuery from '../../utils/baseQuery';
import { apiSlice } from './apiSlice';

const invalidateDashboard = async (_, { dispatch, queryFulfilled }) => {
  try {
    await queryFulfilled;
    dispatch(
      apiSlice.util.invalidateTags([
        { type: 'Dashboard', id: 'statistics' },
        { type: 'Dashboard', id: 'revenue-chart' },
        { type: 'Dashboard', id: 'reservations-chart' },
        { type: 'Dashboard', id: 'bookings-chart' },
        { type: 'Dashboard', id: 'popular-baths' },
        { type: 'Dashboard', id: 'recent-activity' },
      ])
    );
  } catch {
    // ignore
  }
};

export const reservationApiSlice = createApi({
    reducerPath: 'reservationApi',
    baseQuery,
    tagTypes: ['Reservations', 'ReservationStatus'],
    endpoints: (builder) => ({
        getReservationsByDate: builder.query({
            query: ({ date, bathId }) => {
                const params = new URLSearchParams();
                params.append('date', date);
                if (bathId !== undefined && bathId !== null) {
                    params.append('bath_id', bathId);
                }
                return `/admin/reservations/?${params.toString()}`;
            },
            providesTags: (result, error, arg) => [{ type: 'Reservations', id: arg.date }],
        }),
        getReservationsRange: builder.query({
            query: ({ dateFrom, dateTo, bathId }) => {
                const params = new URLSearchParams();
                if (dateFrom) params.append('date_from', dateFrom);
                if (dateTo) params.append('date_to', dateTo);
                if (bathId !== undefined && bathId !== null) {
                    params.append('bath_id', bathId);
                }
                return `/admin/reservations/?${params.toString()}`;
            },
            providesTags: [{ type: 'Reservations', id: 'RANGE' }],
        }),
        createReservation: builder.mutation({
            query: (body) => ({
                url: '/admin/reservations/',
                method: 'POST',
                body,
            }),
            invalidatesTags: ['Reservations'],
            onQueryStarted: invalidateDashboard,
        }),
        updateReservation: builder.mutation({
            query: ({ id, ...body }) => ({
                url: `/admin/reservations/${id}`,
                method: 'PUT',
                body,
            }),
            invalidatesTags: ['Reservations'],
            onQueryStarted: invalidateDashboard,
        }),
        deleteReservation: builder.mutation({
            query: (id) => ({
                url: `/admin/reservations/${id}`,
                method: 'DELETE',
            }),
            invalidatesTags: ['Reservations'],
            onQueryStarted: invalidateDashboard,
        }),
        getReservationStatuses: builder.query({
            query: () => '/admin/reservation-status/',
            providesTags: [{ type: 'ReservationStatus', id: 'LIST' }],
        }),
        getAllReservations: builder.query({
            query: (params = {}) => {
                const queryParams = new URLSearchParams();
                if (params.status) queryParams.append('status', params.status);
                const queryString = queryParams.toString();
                return `/admin/reservations/${queryString ? `?${queryString}` : ''}`;
            },
            providesTags: [{ type: 'Reservations', id: 'ALL' }],
        }),
        getReservationById: builder.query({
            query: (id) => `/admin/reservations/${id}`,
            providesTags: (result, error, id) => [{ type: 'Reservations', id }],
        }),
    }),
});

export const {
    useGetReservationsByDateQuery,
    useGetReservationsRangeQuery,
    useCreateReservationMutation,
    useUpdateReservationMutation,
    useDeleteReservationMutation,
    useGetReservationStatusesQuery,
    useGetAllReservationsQuery,
    useGetReservationByIdQuery,

} = reservationApiSlice;