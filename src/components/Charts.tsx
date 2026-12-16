import { useEffect, useRef } from 'react';
import {
  Chart,
  LineController,
  LineElement,
  PointElement,
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  Filler,
  Tooltip,
  Legend,
} from 'chart.js';

Chart.register(
  LineController,
  LineElement,
  PointElement,
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  Filler,
  Tooltip,
  Legend
);

interface ExamTrendChartProps {
  examTrend: Record<string, number>;
}

export function ExamTrendLineChart({ examTrend }: ExamTrendChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    const labels = Object.keys(examTrend);
    const values = Object.values(examTrend);

    const chart = new Chart(canvasRef.current, {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Average Score (%)',
            data: values,
            borderColor: '#1d4ed8',
            backgroundColor: 'rgba(29, 78, 216, 0.10)',
            borderWidth: 2.5,
            pointBackgroundColor: '#1d4ed8',
            pointRadius: 4,
            fill: true,
            tension: 0.25,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
        },
        scales: {
          y: {
            beginAtZero: true,
            max: 100,
            grid: { color: '#f1f5f9' },
            ticks: { callback: (v) => `${v}%` },
          },
          x: {
            grid: { display: false },
          },
        },
      },
    });

    return () => chart.destroy();
  }, [examTrend]);

  return (
    <div className="h-64 w-full">
      <canvas ref={canvasRef} />
    </div>
  );
}

interface SubjectBarChartProps {
  items: { label: string; value: number; isWeak: boolean }[];
  datasetLabel: string;
}

export function SubjectAverageBarChart({ items, datasetLabel }: SubjectBarChartProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!canvasRef.current) return;
    const palette = ['#2563eb', '#0d9488', '#4f46e5', '#0284c7', '#7c3aed'];
    const chart = new Chart(canvasRef.current, {
      type: 'bar',
      data: {
        labels: items.map((i) => i.label),
        datasets: [
          {
            label: datasetLabel,
            data: items.map((i) => i.value),
            backgroundColor: items.map((i, idx) =>
              i.isWeak ? '#dc2626' : palette[idx % palette.length]
            ),
            borderRadius: 6,
            maxBarThickness: 44,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
        },
        scales: {
          y: {
            beginAtZero: true,
            max: 100,
            grid: { color: '#f1f5f9' },
            ticks: { callback: (v) => `${v}%` },
          },
          x: {
            grid: { display: false },
          },
        },
      },
    });

    return () => chart.destroy();
  }, [items, datasetLabel]);

  return (
    <div className="h-64 w-full">
      <canvas ref={canvasRef} />
    </div>
  );
}
