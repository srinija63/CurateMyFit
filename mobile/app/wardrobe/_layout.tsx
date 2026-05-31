import { Stack } from 'expo-router';

export default function WardrobeLayout() {
  return (
    <Stack>
      <Stack.Screen
        name="index"
        options={{
          headerBackTitle: 'Back',
          title: 'Wardrobe',
        }}
      />
      <Stack.Screen
        name="[id]"
        options={{
          headerBackTitle: 'Back',
          title: 'Item',
        }}
      />
    </Stack>
  );
}
